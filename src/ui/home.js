// home.js — 홈: 위는 스크롤 3D 이야기(story.js), 아래는 100종 컬렉션(collection.js).
import { h, store } from './dom.js';
import { storySection } from './story.js';
import { collectionSection } from './collection.js';

export function homePage(root, ctx) {
  const N = store.get('N');
  const coll = collectionSection(ctx, { N });
  // 이야기의 버튼은 컬렉션으로 내려간다
  const toCollection = (e) => {
    if (e) e.preventDefault();
    coll.el.scrollIntoView();
  };
  const story = storySection(ctx, { N, toCollection });
  root.append(h('div', { class: 'page' }, story.el, coll.el));
  ctx.onTheme = () => { story.onTheme(); coll.onTheme(); };

  return () => { ctx.onTheme = null; story.dispose(); coll.dispose(); };
}
