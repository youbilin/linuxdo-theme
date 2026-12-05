import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyMarkdownLinePrefix,
  applyMarkdownLink,
  applyMarkdownWrap,
} from '../shared/utils/markdown-edit';
import {
  absolutizePreviewUrl,
  pickPreviewImageSrc,
  renderMarkdownFallback,
} from '../shared/utils/markdown-preview';

test('applyMarkdownWrap wraps a selection and placeholders an empty caret', () => {
  const wrapped = applyMarkdownWrap('hello world', 6, 11, {
    before: '**',
    after: '**',
    placeholder: '粗体',
  });
  assert.equal(wrapped.value, 'hello **world**');
  assert.equal(wrapped.value.slice(wrapped.selectionStart, wrapped.selectionEnd), 'world');

  const empty = applyMarkdownWrap('hello', 5, 5, {
    before: '`',
    after: '`',
    placeholder: '代码',
  });
  assert.equal(empty.value, 'hello`代码`');
  assert.equal(empty.value.slice(empty.selectionStart, empty.selectionEnd), '代码');
});

test('applyMarkdownLinePrefix toggles quote and list markers per line', () => {
  const quoted = applyMarkdownLinePrefix('one\ntwo', 0, 7, '> ');
  assert.equal(quoted.value, '> one\n> two');
  const cleared = applyMarkdownLinePrefix(quoted.value, quoted.selectionStart, quoted.selectionEnd, '> ');
  assert.equal(cleared.value, 'one\ntwo');
});

test('applyMarkdownLink uses the selection as the label or the href', () => {
  const label = applyMarkdownLink('see docs', 4, 8);
  assert.equal(label.value, 'see [docs](https://)');
  const href = applyMarkdownLink('https://linux.do', 0, 'https://linux.do'.length);
  assert.equal(href.value, '[链接文字](https://linux.do)');
});

test('renderMarkdownFallback escapes HTML and renders the common Discourse subset', () => {
  const html = renderMarkdownFallback('## 标题\n\n**粗** 与 `<script>`\n\n- 一\n- 二\n\n> 引用');
  assert.match(html, /<h2>标题<\/h2>/);
  assert.match(html, /<strong>粗<\/strong>/);
  assert.match(html, /&lt;script&gt;/);
  assert.doesNotMatch(html, /<script>/);
  assert.match(html, /<ul><li>一<\/li><li>二<\/li><\/ul>/);
  assert.match(html, /<blockquote>/);
  const withImage = renderMarkdownFallback('看图\n\n![图|100x80](https://linux.do/uploads/a.png)');
  assert.match(withImage, /<img src="https:\/\/linux\.do\/uploads\/a\.png"/);
  assert.match(withImage, /loading="eager"/);
});

test('uploaded images preview through the Discourse short-url instead of disappearing', () => {
  const html = renderMarkdownFallback('![图|100x80](upload://abcABC.png)');
  assert.match(html, /src="https:\/\/linux\.do\/uploads\/short-url\/abcABC\.png"/);
  assert.match(html, /data-orig-src="upload:\/\/abcABC\.png"/);
  assert.match(html, /alt="图"/);
  assert.equal(
    absolutizePreviewUrl('upload://abcABC.jpeg', 'https://example.com'),
    'https://example.com/uploads/short-url/abcABC.jpeg'
  );
});

test('pickPreviewImageSrc ignores Discourse transparent placeholders', () => {
  assert.equal(
    pickPreviewImageSrc({
      src: '/images/transparent.png',
      dataOrigSrc: 'upload://abcABC.jpeg',
      href: 'https://linux.do/t/topic/1',
    }),
    'https://linux.do/uploads/short-url/abcABC.jpeg'
  );
  assert.equal(
    pickPreviewImageSrc({
      src: 'https://cdn.ldstatic.com/original/1X/a.png',
      dataOrigSrc: 'upload://abcABC.png',
    }),
    'https://cdn.ldstatic.com/original/1X/a.png'
  );
  assert.equal(absolutizePreviewUrl('//cdn.ldstatic.com/a.png'), 'https://cdn.ldstatic.com/a.png');
});
