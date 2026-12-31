"""Read windows of large remote GeoTIFFs with HTTP range requests (standard library and NumPy only).

The prepared-terrain scripts use this to take a few square kilometres out of multi-gigabyte
mission mosaics without downloading them whole. It reads classic and BigTIFF headers, strips or
tiles, and uncompressed, LZW or Deflate data (with the horizontal or floating-point predictor),
which covers the USGS Astrogeology mosaics and cloud-optimised GeoTIFFs with internal overviews.
Every byte range read is cached under the given directory, so a re-run reads nothing twice.
"""
from __future__ import annotations

import hashlib
import math
import struct
import threading
import time
import zlib
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass, field
from pathlib import Path
from urllib.request import Request, urlopen

import numpy as np

try:  # a compiled LZW decoder, much faster than the pure-Python one below
    import imagecodecs
except ImportError:  # pragma: no cover - optional
    imagecodecs = None

TYPE_SIZES = {1: 1, 2: 1, 3: 2, 4: 4, 5: 8, 6: 1, 7: 1, 8: 2, 9: 4, 10: 8, 11: 4, 12: 8, 16: 8, 17: 8, 18: 8}
TYPE_FORMATS = {1: 'B', 2: 's', 3: 'H', 4: 'I', 5: 'II', 6: 'b', 7: 'B', 8: 'h', 9: 'i', 10: 'ii', 11: 'f', 12: 'd', 16: 'Q', 17: 'q', 18: 'Q'}
USER_AGENT = 'universal-cosmos-data-preparation'


def _write_atomically(path: Path, data: bytes) -> None:
    """Write through a temporary file, so a reader never sees a partly written range."""
    partial = path.with_name(f'{path.name}.{threading.get_ident()}.part')
    partial.write_bytes(data)
    partial.replace(path)


class RangeReader:
    """Byte ranges of one URL, each cached in its own file.

    With `header_bytes`, the first read fetches that many leading bytes at once and serves every
    read inside them from it: a cloud-optimised GeoTIFF keeps all its directories there.
    """

    def __init__(self, url: str, cache: Path, max_bytes: int, header_bytes: int = 0):
        self.url = url
        self.cache = cache
        self.max_bytes = max_bytes
        self.header_bytes = header_bytes
        self.fetched = 0
        self._header: bytes | None = None
        cache.mkdir(parents=True, exist_ok=True)
        self.prefix = hashlib.sha256(url.encode()).hexdigest()[:16]

    def _leading(self) -> bytes:
        if self._header is None:
            path = self.cache / f'{self.prefix}-header-{self.header_bytes}.bin'
            if path.exists():
                self._header = path.read_bytes()
            else:
                # A file shorter than the request comes back whole, which is still a valid header.
                self._header = _fetch_range(self.url, 0, self.header_bytes, exact=False)
                _write_atomically(path, self._header)
        return self._header

    def read(self, start: int, length: int) -> bytes:
        if start + length <= self.header_bytes:
            leading = self._leading()
            if start + length <= len(leading):
                return leading[start:start + length]
        path = self.cache / f'{self.prefix}-{start}-{length}.bin'
        if path.exists() and path.stat().st_size == length:
            data = path.read_bytes()
            if len(data) == length:
                return data
        if self.fetched + length > self.max_bytes:
            raise RuntimeError(f'Refusing to read more than {self.max_bytes} bytes from {self.url}')
        data = _fetch_range(self.url, start, length)
        self.fetched += length
        _write_atomically(path, data)
        return data


@dataclass
class TiffLayout:
    width: int
    height: int
    bits: int
    sample_format: int
    samples: int
    compression: int
    predictor: int
    tiled: bool
    block_width: int
    block_height: int
    offsets: list[int]
    counts: list[int]
    big_endian: bool
    pixel_scale: tuple[float, ...] = ()
    tiepoint: tuple[float, ...] = ()
    nodata: float | None = None
    extra: dict = field(default_factory=dict)

    @property
    def dtype(self) -> np.dtype:
        kind = {1: 'u', 2: 'i', 3: 'f'}[self.sample_format]
        return np.dtype(('>' if self.big_endian else '<') + kind + str(self.bits // 8))


def read_layout(reader: RangeReader, image: int = 0) -> TiffLayout:
    """The layout of the file's `image`-th directory (in a cloud-optimised GeoTIFF, 1, 2, ... are
    the overviews, each half the size of the one before; they carry no georeferencing of their own)."""
    head = reader.read(0, 16)
    big_endian = head[:2] == b'MM'
    if head[:2] not in (b'II', b'MM'):
        raise RuntimeError('Not a TIFF')
    e = '>' if big_endian else '<'
    magic = struct.unpack(e + 'H', head[2:4])[0]
    big = magic == 43
    if magic not in (42, 43):
        raise RuntimeError('Unknown TIFF version')
    ifd = struct.unpack(e + 'Q', head[8:16])[0] if big else struct.unpack(e + 'I', head[4:8])[0]
    count_size, entry_size, offset_format = (8, 20, 'Q') if big else (2, 12, 'I')
    for _ in range(image + 1):
        if ifd == 0:
            raise RuntimeError(f'The TIFF has no image {image}')
        count = struct.unpack(e + ('Q' if big else 'H'), reader.read(ifd, count_size))[0]
        if not 0 < count < 512:
            raise RuntimeError('Implausible TIFF directory')
        directory = ifd
        pointer = reader.read(ifd + count_size + count * entry_size, 8 if big else 4)
        ifd = struct.unpack(e + offset_format, pointer)[0]
    raw = reader.read(directory + count_size, count * entry_size)
    tags: dict[int, tuple] = {}
    for i in range(count):
        entry = raw[i * entry_size:(i + 1) * entry_size]
        tag, kind = struct.unpack(e + 'HH', entry[:4])
        n = struct.unpack(e + ('Q' if big else 'I'), entry[4:4 + (8 if big else 4)])[0]
        inline = entry[(12 if big else 8):]
        size = TYPE_SIZES.get(kind, 1) * n
        data = inline[:size] if size <= len(inline) else reader.read(struct.unpack(e + offset_format, inline[:8 if big else 4])[0], size)
        if kind == 2:
            tags[tag] = (data.rstrip(b'\0').decode('latin-1'),)
        else:
            fmt = TYPE_FORMATS[kind]
            tags[tag] = struct.unpack(e + fmt * n, data[:size]) if kind not in (5, 10) else struct.unpack(e + fmt[0] * (2 * n), data[:size])
    tiled = 322 in tags
    layout = TiffLayout(
        width=tags[256][0], height=tags[257][0], bits=tags[258][0], sample_format=tags.get(339, (1,))[0],
        samples=tags.get(277, (1,))[0], compression=tags.get(259, (1,))[0], predictor=tags.get(317, (1,))[0], tiled=tiled,
        block_width=tags[322][0] if tiled else tags[256][0], block_height=tags[323][0] if tiled else tags.get(278, (tags[257][0],))[0],
        offsets=list(tags[324 if tiled else 273]), counts=list(tags[325 if tiled else 279]), big_endian=big_endian,
        pixel_scale=tags.get(33550, ()), tiepoint=tags.get(33922, ()),
        nodata=float(tags[42113][0]) if 42113 in tags and tags[42113][0].strip() not in ('', 'nan') else None,
        extra={'geo_ascii': tags.get(34737, ('',))[0], 'geo_doubles': tags.get(34736, ()), 'geo_keys': tags.get(34735, ())})
    if layout.samples != 1 and layout.bits != 8:
        raise RuntimeError('Only single-band rasters, or 8-bit multi-band, are supported')
    if layout.compression not in (1, 5, 8, 32946):
        raise RuntimeError(f'Unsupported TIFF compression {layout.compression}')
    return layout


def lzw_decode(data: bytes) -> bytes:
    """TIFF LZW (MSB-first, with the early change)."""
    out = bytearray()
    table = [bytes([i]) for i in range(256)] + [b'', b'']
    bits, value, nbits, width = 0, 0, 0, 9
    previous = None
    position = 0
    total = len(data) * 8
    while bits + width <= total:
        value = 0
        for _ in range(width):
            byte = data[(bits >> 3)]
            value = (value << 1) | ((byte >> (7 - (bits & 7))) & 1)
            bits += 1
        code = value
        if code == 257:
            break
        if code == 256:
            table = table[:258]
            width = 9
            previous = None
            continue
        if previous is None:
            entry = table[code]
        elif code < len(table):
            entry = table[code]
            table.append(previous + entry[:1])
        else:
            entry = previous + previous[:1]
            table.append(entry)
        out += entry
        previous = entry
        if len(table) >= (1 << width) - 1 and width < 12:
            width += 1
        position += 1
    return bytes(out)


def decode_block(layout: TiffLayout, data: bytes, rows: int) -> np.ndarray:
    if layout.compression == 5:
        data = imagecodecs.lzw_decode(data) if imagecodecs is not None else lzw_decode(data)
    elif layout.compression in (8, 32946):
        data = zlib.decompress(data)
    columns = layout.block_width * layout.samples
    if layout.predictor == 3:
        # Floating-point predictor (Adobe TIFF Technical Note 3): each row holds its values' bytes as
        # planes, most significant first, differenced byte by byte across the whole row.
        item = layout.dtype.itemsize
        planes = np.frombuffer(data, dtype=np.uint8)[: rows * columns * item].reshape(rows, columns * item)
        planes = np.cumsum(planes, axis=1, dtype=np.uint8).reshape(rows, item, columns)
        values = np.ascontiguousarray(planes.transpose(0, 2, 1)).view(layout.dtype.newbyteorder('>')).reshape(rows, columns)
        block = values.astype(layout.dtype)
    else:
        block = np.frombuffer(data, dtype=layout.dtype)[: rows * columns].reshape(rows, columns)
    if layout.predictor == 2:
        # Differences run per sample across the row (RGB pixels difference red with red).
        shaped = block.reshape(rows, layout.block_width, layout.samples)
        accumulated = np.cumsum(shaped.astype(np.int64 if layout.dtype.kind in 'iu' else np.float64), axis=1)
        if layout.dtype.kind in 'iu':
            accumulated %= 1 << (8 * layout.dtype.itemsize)
        block = accumulated.astype(layout.dtype).reshape(rows, columns)
    return block.reshape(rows, layout.block_width, layout.samples) if layout.samples > 1 else block


def read_window(reader: RangeReader, layout: TiffLayout, row0: int, row1: int, col0: int, col1: int) -> np.ndarray:
    """Rows row0..row1 and columns col0..col1, inclusive, as native-endian values."""
    if row0 < 0 or col0 < 0 or row1 >= layout.height or col1 >= layout.width or row1 < row0 or col1 < col0:
        raise RuntimeError('Window outside the raster')
    shape = (row1 - row0 + 1, col1 - col0 + 1) + ((layout.samples,) if layout.samples > 1 else ())
    out = np.empty(shape, dtype=layout.dtype.newbyteorder('='))
    across = math.ceil(layout.width / layout.block_width)
    for block_row in range(row0 // layout.block_height, row1 // layout.block_height + 1):
        block_cols = range(col0 // layout.block_width, col1 // layout.block_width + 1) if layout.tiled else [0]
        for block_col in block_cols:
            index = block_row * across + block_col if layout.tiled else block_row
            top = block_row * layout.block_height
            rows = layout.block_height if layout.tiled else min(layout.block_height, layout.height - top)
            if layout.compression == 1 and not layout.tiled:
                # Uncompressed strips: read only the wanted columns' bytes of each row.
                item = layout.dtype.itemsize * layout.samples
                first, last = max(row0, top), min(row1, top + rows - 1)
                start = layout.offsets[index] + ((first - top) * layout.width + col0) * item
                length = ((last - first) * layout.width + (col1 - col0 + 1)) * item
                raw = np.frombuffer(reader.read(start, length), dtype=layout.dtype)
                for r in range(first, last + 1):
                    line = raw[(r - first) * layout.width * layout.samples:][: (col1 - col0 + 1) * layout.samples]
                    out[r - row0] = line.reshape(out.shape[1:])
                continue
            block = decode_block(layout, reader.read(layout.offsets[index], layout.counts[index]), rows)
            left = block_col * layout.block_width
            r0, r1 = max(row0, top), min(row1, top + rows - 1)
            c0, c1 = max(col0, left), min(col1, left + layout.block_width - 1)
            out[r0 - row0:r1 - row0 + 1, c0 - col0:c1 - col0 + 1] = block[r0 - top:r1 - top + 1, c0 - left:c1 - left + 1]
    return out


def _fetch_range(url: str, start: int, length: int, attempts: int = 5, exact: bool = True) -> bytes:
    for attempt in range(attempts):
        try:
            request = Request(url, headers={'Range': f'bytes={start}-{start + length - 1}', 'User-Agent': USER_AGENT})
            with urlopen(request, timeout=180) as response:
                if response.status != 206:
                    raise RuntimeError('The source must honour HTTP Range; refusing a whole-file download')
                data = response.read()
            if len(data) != length and (exact or len(data) == 0 or len(data) > length):
                raise OSError(f'Truncated range: {len(data)} of {length} bytes')
            return data
        except OSError as error:
            # A missing file is not worth retrying.
            if attempt == attempts - 1 or getattr(error, 'code', None) in (403, 404):
                raise
            # A server asking us to slow down (429) gets a longer pause than a dropped connection.
            time.sleep((15 if getattr(error, 'code', None) == 429 else 1) * 2 ** attempt)
    raise RuntimeError('unreachable')


def read_window_parallel(url: str, layout: TiffLayout, row0: int, row1: int, col0: int, col1: int, cache: Path,
                         max_bytes: int, workers: int = 16, chunk_bytes: int = 4 << 20) -> np.ndarray:
    """A window of an uncompressed one-row-per-strip raster, read with parallel range requests.

    Wide windows read whole rows in contiguous chunks; narrow ones read each row's wanted columns.
    The assembled window is cached as one .npy file, so a re-run reads nothing.
    """
    if layout.compression != 1 or layout.tiled or layout.block_height != 1 or layout.samples != 1:
        raise RuntimeError('Parallel windows need uncompressed single-band rows')
    if row0 < 0 or col0 < 0 or row1 >= layout.height or col1 >= layout.width or row1 < row0 or col1 < col0:
        raise RuntimeError('Window outside the raster')
    key = hashlib.sha256(f'{url}|{row0}|{row1}|{col0}|{col1}'.encode()).hexdigest()[:20]
    path = cache / f'window-{key}.npy'
    if path.exists():
        return np.load(path)
    item = layout.dtype.itemsize
    rows, cols = row1 - row0 + 1, col1 - col0 + 1
    contiguous = all(layout.counts[r] == layout.width * item and layout.offsets[r + 1] == layout.offsets[r] + layout.counts[r]
                     for r in range(row0, row1))
    # Whole rows in a few large requests when they cost at most ~16 times the wanted bytes: many
    # tiny per-row requests are slower, and some archives throttle them.
    whole_bytes = rows * layout.width * item
    whole_rows = contiguous and (cols / layout.width > 0.3 or (rows > 64 and whole_bytes <= min(max_bytes, 16 * rows * cols * item)))
    if whole_rows:
        per_chunk = max(1, chunk_bytes // (layout.width * item))
        tasks = [(r, min(row1, r + per_chunk - 1)) for r in range(row0, row1 + 1, per_chunk)]
        total = rows * layout.width * item
    else:
        tasks = [(r, r) for r in range(row0, row1 + 1)]
        total = rows * cols * item
    if total > max_bytes:
        raise RuntimeError(f'Window needs {total} bytes, more than the {max_bytes}-byte limit')
    out = np.empty((rows, cols), dtype=layout.dtype.newbyteorder('='))

    def task(span: tuple[int, int]) -> tuple[int, int, bytes]:
        first, last = span
        if whole_rows:
            start = layout.offsets[first]
            return first, last, _fetch_range(url, start, (last - first + 1) * layout.width * item)
        return first, last, _fetch_range(url, layout.offsets[first] + col0 * item, cols * item)

    started, done = time.time(), 0
    cache.mkdir(parents=True, exist_ok=True)
    with ThreadPoolExecutor(workers) as pool:
        for first, last, data in pool.map(task, tasks):
            values = np.frombuffer(data, dtype=layout.dtype)
            if whole_rows:
                out[first - row0:last - row0 + 1] = values.reshape(last - first + 1, layout.width)[:, col0:col1 + 1]
            else:
                out[first - row0] = values
            done += len(data)
            if len(tasks) > 20 and (last - row0) % max(1, rows // 10) < (last - first + 1):
                print(f'  {done / 1e6:.0f} of {total / 1e6:.0f} MB, {done / 1e6 / max(1e-3, time.time() - started):.1f} MB/s', flush=True)
    np.save(path, out)
    return out


def read_strips_parallel(url: str, layout: TiffLayout, row0: int, row1: int, col0: int, col1: int, cache: Path,
                         max_bytes: int, workers: int = 16, chunk_bytes: int = 8 << 20) -> np.ndarray:
    """A window of a compressed (LZW or Deflate) single-band raster stored in strips.

    Runs of consecutive strips are fetched as single parallel range requests and decoded whole, so
    the byte limit counts compressed bytes. The assembled window is cached as one .npy file.
    """
    if layout.tiled or layout.samples != 1:
        raise RuntimeError('Strip windows need an untiled single-band raster')
    if row0 < 0 or col0 < 0 or row1 >= layout.height or col1 >= layout.width or row1 < row0 or col1 < col0:
        raise RuntimeError('Window outside the raster')
    key = hashlib.sha256(f'{url}|strips|{row0}|{row1}|{col0}|{col1}'.encode()).hexdigest()[:20]
    path = cache / f'window-{key}.npy'
    if path.exists():
        return np.load(path)
    height = layout.block_height
    strips = range(row0 // height, row1 // height + 1)
    total = sum(layout.counts[s] for s in strips)
    if total > max_bytes:
        raise RuntimeError(f'Window needs {total} compressed bytes, more than the {max_bytes}-byte limit')
    groups: list[list[int]] = []
    size = 0
    for s in strips:
        joined = groups and layout.offsets[s] == layout.offsets[groups[-1][-1]] + layout.counts[groups[-1][-1]]
        if not joined or size + layout.counts[s] > chunk_bytes:
            groups.append([])
            size = 0
        groups[-1].append(s)
        size += layout.counts[s]
    out = np.empty((row1 - row0 + 1, col1 - col0 + 1), dtype=layout.dtype.newbyteorder('='))

    def task(group: list[int]) -> list[tuple[int, np.ndarray]]:
        start = layout.offsets[group[0]]
        data = _fetch_range(url, start, layout.offsets[group[-1]] + layout.counts[group[-1]] - start)
        blocks = []
        for s in group:
            top = s * height
            rows = min(height, layout.height - top)
            piece = data[layout.offsets[s] - start: layout.offsets[s] - start + layout.counts[s]]
            blocks.append((top, decode_block(layout, piece, rows)))
        return blocks

    started, done = time.time(), 0
    cache.mkdir(parents=True, exist_ok=True)
    with ThreadPoolExecutor(workers) as pool:
        for index, blocks in enumerate(pool.map(task, groups)):
            for top, block in blocks:
                r0, r1 = max(row0, top), min(row1, top + block.shape[0] - 1)
                out[r0 - row0:r1 - row0 + 1] = block[r0 - top:r1 - top + 1, col0:col1 + 1]
            done += sum(layout.counts[s] for s in groups[index])
            if len(groups) > 20 and index % max(1, len(groups) // 10) == 0:
                print(f'  {done / 1e6:.0f} of {total / 1e6:.0f} MB, {done / 1e6 / max(1e-3, time.time() - started):.1f} MB/s', flush=True)
    np.save(path, out)
    return out
