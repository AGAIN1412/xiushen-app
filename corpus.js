import { CORPUS_URL } from './constants.js';

/**
 * 加载并解压《毛选》全七卷 387 篇语料。
 * 自动兼容两种静态托管行为：
 * 1) 返回原始 gzip 字节（以 0x1f 0x8b 开头）→ 使用 DecompressionStream 本地解压；
 * 2) CDN / 服务器已透传 Content-Encoding: gzip 透明解压 → 直接按 UTF-8 解析。
 */
export async function loadCorpusData(url = CORPUS_URL) {
  const resp = await fetch(url);
  if (!resp.ok) {
    throw new Error(`无法获取语料文件（HTTP ${resp.status}）`);
  }
  const buffer = await resp.arrayBuffer();
  const bytes = new Uint8Array(buffer);

  let jsonText;
  const isGzip = bytes.length >= 2 && bytes[0] === 0x1f && bytes[1] === 0x8b;
  if (isGzip) {
    if (typeof DecompressionStream === 'undefined') {
      throw new Error('请使用新版 Chrome / Edge / Safari / Firefox 打开。');
    }
    const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
    jsonText = await new Response(stream).text();
  } else {
    jsonText = new TextDecoder('utf-8').decode(bytes);
  }

  const parsed = JSON.parse(jsonText);
  if (!Array.isArray(parsed) || !parsed.length) {
    throw new Error('语料数据格式异常');
  }
  return parsed;
}
