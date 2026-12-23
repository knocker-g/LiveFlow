'use strict';
// Synthetic pictures: a PNG made here, and one small JPEG of a plain test pattern.
const { deflateSync, crc32 } = require('node:zlib');
function chunk(type, data = []) {
    const bytes = Buffer.from(data), out = Buffer.alloc(bytes.length + 12);
    out.writeUInt32BE(bytes.length); out.write(type, 4, 'latin1'); bytes.copy(out, 8);
    out.writeUInt32BE(crc32(out.subarray(4, 8 + bytes.length)), 8 + bytes.length);
    return out;
}
function png(width, height, extra = []) {
    const head = Buffer.alloc(13);
    head.writeUInt32BE(width); head.writeUInt32BE(height, 4); head[8] = 8; head[9] = 6;
    return Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), chunk('IHDR', head), ...extra.map(part => chunk(...part)),
        chunk('IDAT', deflateSync(Buffer.alloc((width * 4 + 1) * height))), chunk('IEND')]);
}
const jpeg = Buffer.from('/9j/4AAQSkZJRgABAgAAAQABAAD/2wBDAAoHBwgHBgoICAgLCgoLDhgQDg0NDh0VFhEYIx8lJCIfIiEmKzcvJik0KSEiMEExNDk7Pj4+JS5ESUM8SDc9Pjv/2wBDAQoLCw4NDhwQEBw7KCIoOzs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozv/wAARCAAgACADASIAAhEBAxEB/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/8QAHwEAAwEBAQEBAQEBAQAAAAAAAAECAwQFBgcICQoL/8QAtREAAgECBAQDBAcFBAQAAQJ3AAECAxEEBSExBhJBUQdhcRMiMoEIFEKRobHBCSMzUvAVYnLRChYkNOEl8RcYGRomJygpKjU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6goOEhYaHiImKkpOUlZaXmJmaoqOkpaanqKmqsrO0tba3uLm6wsPExcbHyMnK0tPU1dbX2Nna4uPk5ebn6Onq8vP09fb3+Pn6/9oADAMBAAIRAxEAPwDpp5+vNZ08/XmiefrzXYaBoFkumw3NzbxzzTpvJcblCnkAA8dMfrzivlsDgeY9WtWUUefzz+9Z08/XmvVtY8K6bqNjIkNpDb3AQ+TJGNgDds4HI49DxnFeMzz+9fWYLCJuyOKVW6Ohnn969H8Ma3b6rpcCeepu4k2yxs+X+XA3HPJB4OffGa8nnn681nzz+9GEwTasgqyTPcNc1yz0HTpLq6mjDhGMULPhpWH8I6nqRzjjOTXz9PP15onn681nzz9ea+ry7LuTV63OOUrH/9k=', 'base64');
module.exports = { png, jpeg };
