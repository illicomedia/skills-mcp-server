const NEWLINE = 0x0a;

/**
 * Splits a byte stream into lines while never holding more than `maxBytes` of one line:
 * a line that grows past the cap is dropped as it arrives (not after it is fully read),
 * reported once through `onOversize`, and the framer resumes at the next newline.
 * Lines are decoded as UTF-8 only once complete, so a multi-byte character may span chunks.
 */
export class LineFramer {
  private readonly maxBytes: number;
  private readonly onLine: (line: string) => void;
  private readonly onOversize: () => void;
  private pending: Buffer[] = [];
  private pendingBytes = 0;
  /** `discard` from the moment a line passes the cap until its newline. */
  private mode: 'collect' | 'discard' = 'collect';

  constructor(maxBytes: number, onLine: (line: string) => void, onOversize: () => void) {
    this.maxBytes = maxBytes;
    this.onLine = onLine;
    this.onOversize = onOversize;
  }

  push(chunk: Buffer): void {
    let start = 0;
    while (start <= chunk.length) {
      const newline = chunk.indexOf(NEWLINE, start);
      const end = newline === -1 ? chunk.length : newline;
      this.take(chunk.subarray(start, end));
      if (newline === -1) {
        return;
      }
      this.finishLine();
      start = newline + 1;
    }
  }

  /** The stream ended: a last line without a trailing newline still counts. */
  end(): void {
    this.finishLine();
  }

  private take(part: Buffer): void {
    if (this.mode === 'discard' || part.length === 0) {
      return;
    }
    if (this.pendingBytes + part.length > this.maxBytes) {
      this.pending = [];
      this.pendingBytes = 0;
      this.mode = 'discard';
      this.onOversize();
      return;
    }
    // A copy: a view would keep the whole incoming chunk alive and see later changes to it.
    this.pending.push(Buffer.from(part));
    this.pendingBytes += part.length;
  }

  private finishLine(): void {
    const finished = this.mode;
    const line = Buffer.concat(this.pending).toString('utf8');
    this.pending = [];
    this.pendingBytes = 0;
    this.mode = 'collect';
    if (finished === 'collect') {
      this.onLine(line);
    }
  }
}
