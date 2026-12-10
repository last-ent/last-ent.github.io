// ==UserScript==
// @name         Lichess Curator Tags
// @namespace    https://last-ent.com/curator-tags/
// @version      1.0.0
// @description  In Lichess analysis/studies, press v / r / ] / m / c on a move to prepend the Lichess Curator tags [Viz] / [Refutation] / [Endgame] / [Miseval] / [Crit] to that move's comment.
// @author       last-ent
// @match        https://lichess.org/analysis/*
// @match        https://lichess.org/study/*
// @run-at       document-idle
// @grant        none
// @license      MIT
// @downloadURL  https://last-ent.com/curator-tags/lichess-curator-tags.user.js
// @updateURL    https://last-ent.com/curator-tags/lichess-curator-tags.user.js
// @supportURL   https://last-ent.com/curator-tags/
// ==/UserScript==

/*
 * Tag strings deliberately mirror the Lichess Curator (last-ent.com/curator).
 * The curator detects tags with:  /\[\s*(Endgame|Refutation|Miseval|Viz|Crit)\s*\]/gi
 * and writes them canonically as: [Endgame] [Refutation] [Miseval] [Viz] [Crit]
 *
 * Behaviour:
 *  - Tags are detected anywhere in a comment (case / inner-space tolerant),
 *    matching the curator's unanchored, global regex.
 *  - A move may hold several tags. Pressing a key PREPENDS its tag to the
 *    current user's comment, keeping a unique set (no duplicate tag).
 *  - Studies persist the comment through Lichess' own study socket
 *    (`study.makeChange('setComment', …)`), exactly like the native comment box.
 *  - Plain /analysis has no persistent comment storage in current Lichess, so
 *    there the tag is added to the client-side move tree (it shows in the move
 *    list and is included when you export PGN, but does not survive a reload).
 */

(function () {
  'use strict';

  // ---- Curator tag definitions -------------------------------------------------
  const TAG_BY_KEY = {
    v: 'Viz',
    r: 'Refutation',
    ']': 'Endgame',
    m: 'Miseval',
    c: 'Crit',
  };

  // ---- helpers -----------------------------------------------------------------
  const escapeRegExp = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

  // Does `text` already contain the given curator tag anywhere?
  const hasTag = (text, name) =>
    new RegExp('\\[\\s*' + escapeRegExp(name) + '\\s*\\]', 'i').test(text || '');

  // Prepend `[Name]` to the text, keeping the rest untouched.
  const prependTag = (text, name) => {
    const tag = '[' + name + ']';
    const rest = (text || '').trim();
    return rest ? tag + ' ' + rest : tag;
  };

  const isEditable = el => {
    if (!el) return false;
    const t = el.tagName;
    return t === 'INPUT' || t === 'TEXTAREA' || t === 'SELECT' || el.isContentEditable === true;
  };

  const commentTexts = node => (node.comments || []).map(c => c.text || '');

  // Optimistic text cache for studies: the server echo can lag a keypress, so
  // rapid v/r/m presses must build on what we just sent, not on stale state.
  const pending = new Map(); // key -> { text, ts }
  const PENDING_TTL = 5000;
  const pendingKey = (chapterId, path) => chapterId + '\u0000' + path;
  const getPending = key => {
    const p = pending.get(key);
    if (!p) return null;
    if (Date.now() - p.ts > PENDING_TTL) {
      pending.delete(key);
      return null;
    }
    return p.text;
  };
  const setPending = (key, text) => {
    pending.set(key, { text, ts: Date.now() });
    if (pending.size > 200) {
      const now = Date.now();
      for (const [k, v] of pending) if (now - v.ts > PENDING_TTL) pending.delete(k);
    }
  };

  const isMine = (by, userId) =>
    !!userId && by && typeof by === 'object' && by.id === userId;

  // ---- tiny toast --------------------------------------------------------------
  let toastEl = null;
  let toastTimer = 0;
  const toast = msg => {
    if (!toastEl) {
      toastEl = document.createElement('div');
      Object.assign(toastEl.style, {
        position: 'fixed',
        right: '16px',
        bottom: '16px',
        zIndex: '10000',
        maxWidth: '320px',
        background: 'rgba(20, 20, 20, 0.92)',
        color: '#fff',
        padding: '8px 12px',
        borderRadius: '6px',
        font: '14px/1.3 system-ui, -apple-system, sans-serif',
        boxShadow: '0 2px 8px rgba(0, 0, 0, 0.4)',
        pointerEvents: 'none',
        opacity: '0',
        transition: 'opacity 0.15s ease',
      });
      document.body.appendChild(toastEl);
    }
    toastEl.textContent = msg;
    toastEl.style.opacity = '1';
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      toastEl.style.opacity = '0';
    }, 1400);
  };

  // ---- core --------------------------------------------------------------------
  function tagCurrentNode(ctrl, name) {
    const node = ctrl.node;
    if (!node || !node.san) {
      toast('Select a move first');
      return;
    }

    const study = ctrl.study;
    const userId = ctrl.opts && ctrl.opts.userId;

    // ---- Study: persist through the study socket (native comment path) -------
    if (study) {
      if (!study.members || !study.members.canContribute()) {
        toast("You can't comment in this study");
        return;
      }

      const ch = study.vm.chapterId;
      const path = ctrl.path;
      const key = pendingKey(ch, path);
      const pendingText = getPending(key);

      if (commentTexts(node).some(t => hasTag(t, name)) || (pendingText && hasTag(pendingText, name))) {
        toast('[' + name + '] already on this move');
        return;
      }

      const mine = (node.comments || []).find(c => isMine(c.by, userId));
      const base = pendingText != null ? pendingText : mine ? mine.text : '';
      const merged = prependTag(base, name);

      const sent = study.makeChange('setComment', { ch, path, text: merged });
      if (!sent) {
        toast('Enable edit mode (write) to tag');
        return;
      }
      setPending(key, merged);
      toast('Added [' + name + ']');
      return;
    }

    // ---- Plain analysis: client-side only (renders + exports, not persisted) --
    if (commentTexts(node).some(t => hasTag(t, name))) {
      toast('[' + name + '] already on this move');
      return;
    }

    node.comments = node.comments || [];
    // Prefer an existing locally-authored (author-less) comment.
    const mine = node.comments.find(c => !c.by || (typeof c.by === 'object' && !c.by.id));
    const base = mine ? mine.text : '';
    const merged = prependTag(base, name);

    if (mine) {
      mine.text = merged;
    } else {
      node.comments.push({
        id: 'ct' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8),
        by: '',
        text: merged,
      });
    }
    if (typeof ctrl.redraw === 'function') ctrl.redraw();
    toast('Added [' + name + '] (analysis is session-local)');
  }

  function getCtrl() {
    const site = window.site;
    return site && site.analysis ? site.analysis : null;
  }

  // ---- key handling ------------------------------------------------------------
  // Capture phase on document runs before Lichess' Mousetrap (bubble phase),
  // so `v` can be claimed for [Viz] instead of "toggle variation arrows".
  document.addEventListener(
    'keydown',
    e => {
      if (e.ctrlKey || e.metaKey || e.altKey || e.shiftKey) return;

      const name = TAG_BY_KEY[e.key] || (e.code === 'BracketRight' ? 'Endgame' : null);
      if (!name) return;

      // Never fire while typing in a comment box, chat, search, etc.
      if (isEditable(e.target) || isEditable(document.activeElement)) return;

      const ctrl = getCtrl();
      if (!ctrl) return; // not (yet) on an analysis/study page

      e.preventDefault();
      e.stopPropagation();
      tagCurrentNode(ctrl, name);
    },
    true,
  );
})();
