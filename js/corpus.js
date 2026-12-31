import { CORPUS_URL, BOOKS_INDEX_URL, VOLUME_LIST } from './constants.js';

/**
 * 加载并解压单个 .json.gz（或普通 .json）语料文件。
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

/**
 * 加载多书籍注册表（./data/books.json）及全部书籍语料。
 * 每篇文章自动挂载 bookId / bookTitle / bookShort / bookAuthor 字段，
 * 与既有单书语料（mx_001–mx_387）完全向后兼容。
 */
export async function loadAllBooks(indexUrl = BOOKS_INDEX_URL) {
  let registry = null;
  try {
    const resp = await fetch(indexUrl);
    if (resp.ok) {
      const data = await resp.json();
      if (Array.isArray(data) && data.length) registry = data;
    }
  } catch {
    // Fallback to single default book below
  }

  if (!registry) {
    registry = [
      {
        id: 'maoxuan',
        title: '毛泽东选集',
        shortTitle: '毛选',
        author: '毛泽东',
        category: '经典政论',
        subtitle: '全七卷 387 篇原文精读',
        dataUrl: CORPUS_URL,
        volumes: VOLUME_LIST
      }
    ];
  }

  const loaded = await Promise.all(
    registry.map(async (book) => {
      const list = await loadCorpusData(book.dataUrl);
      const vols =
        Array.isArray(book.volumes) && book.volumes.length
          ? book.volumes
          : ['全部', ...Array.from(new Set(list.map((a) => a.v).filter(Boolean)))];
      const stamped = list.map((a) => ({
        ...a,
        bookId: book.id,
        bookTitle: book.title,
        bookShort: book.shortTitle || book.title,
        bookAuthor: book.author || ''
      }));
      return {
        book: {
          ...book,
          shortTitle: book.shortTitle || book.title,
          volumes: vols,
          articleCount: stamped.length
        },
        articles: stamped
      };
    })
  );

  const books = loaded.map((x) => x.book);
  const articles = loaded.flatMap((x) => x.articles);
  return { books, articles };
}
