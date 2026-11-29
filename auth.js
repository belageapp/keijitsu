// ===================================================
// auth.js - 認証・権限モデル（全ページ共通）
//   ロール: member（一般）/ editor（編集者）/ admin（管理者）
// ===================================================
import { onAuthStateChanged, signOut } from 'https://www.gstatic.com/firebasejs/10.12.0/firebase-auth.js';
import { doc, getDoc } from 'https://www.gstatic.com/firebasejs/10.12.0/firebase-firestore.js';
import { auth, db } from './firebase-config.js';
import { FEATURES } from './constants.js?v=1.18.0';

export const ROLE_LABELS = {
  admin:  '管理者',
  editor: '編集者',
  member: '会員',
};

// ロール階層（数値が大きいほど上位）
const ROLE_LEVEL = { member: 1, editor: 2, admin: 3 };

// ── 権限判定 ─────────────────────────────────────────
// イベントの追加・編集・削除、役割割り当て、声かけ者設定 → editor 以上
export function canEdit(userData) {
  return !!userData && ROLE_LEVEL[userData.role] >= ROLE_LEVEL.editor;
}
// ユーザー管理・権限付与 → admin のみ
export function isAdmin(userData) {
  return !!userData && userData.role === 'admin';
}
// プロフィールの基本情報・志・事業内容を編集できるか（本人 or admin）
export function canEditProfile(userData, targetUid) {
  return !!userData && (userData.uid === targetUid || userData.role === 'admin');
}

// ── 認証ガード（各ページ冒頭で await する）──────────────
// 戻り値: { uid, email, ...usersドキュメント }
export function requireAuth() {
  return new Promise((resolve) => {
    onAuthStateChanged(auth, async (user) => {
      // 匿名ログイン（出欠をログインなしで入れた端末）は会員ではないので、ログインしていない扱い
      if (!user || user.isAnonymous) { location.href = 'login.html'; return; }
      try {
        const snap = await getDoc(doc(db, 'users', user.uid));
        if (!snap.exists()) {
          showFatal('アカウントが登録されていません。事務局にご連絡ください。');
          return;
        }
        const data = snap.data();
        if (data.disabled) {
          showFatal('このアカウントは無効化されています。事務局にご連絡ください。');
          return;
        }
        // メール認証は使わず、事務局承認のみをゲートにする
        if (data.status === 'pending') {
          showPending();
          return;
        }
        resolve({ uid: user.uid, email: user.email, ...data });
      } catch (e) {
        showFatal('認証情報の取得に失敗しました：' + e.message);
      }
    });
  });
}

// ── ログイン任意のページ用（イベント一覧・詳細）──────────
// 戻り値: ログイン済みなら requireAuth と同じオブジェクト、未ログインなら null
// 承認待ち・無効化のアカウントは未ログイン扱い（null）にする
export function optionalAuth() {
  return new Promise((resolve) => {
    onAuthStateChanged(auth, async (user) => {
      if (!user || user.isAnonymous) { resolve(null); return; }
      try {
        const snap = await getDoc(doc(db, 'users', user.uid));
        if (!snap.exists()) { resolve(null); return; }
        const data = snap.data();
        if (data.disabled || data.status === 'pending') { resolve(null); return; }
        resolve({ uid: user.uid, email: user.email, ...data });
      } catch (e) {
        resolve(null);
      }
    });
  });
}

export async function logout() {
  await signOut(auth);
  location.href = 'login.html';
}

// ── 共通トップバーを描画（各ページで renderTopbar(userData, 'events') 等）──
export function renderTopbar(userData, active) {
  const links = [
    { key: 'events',  label: 'イベント', href: 'index.html' },
  ];
  if (FEATURES.members && userData) links.push({ key: 'members', label: '会員', href: 'members.html' });
  links.push({ key: 'guide', label: '使い方', href: 'guide.html' });   // 2026-11-28（USER）
  // 会員管理は常にメニューに出す。未ログインで押したときだけログイン画面へ（ログイン後に会員管理へ戻る）
  links.push({ key: 'admin', label: '会員管理', href: userData ? 'admin.html' : 'login.html?next=admin.html' });

  const nav = links.map(l =>
    `<a class="nav-link ${l.key === active ? 'active' : ''}" href="${l.href}">${l.label}</a>`
  ).join('');

  const bar = document.createElement('div');
  bar.className = 'topbar';
  bar.innerHTML = `
    <a href="index.html" class="topbar-brand">経営実践研究会 広島<span class="sub">会員 情報共有アプリ</span></a>
    ${nav}
    <div class="topbar-spacer"></div>
    ${userData ? `
    <div class="topbar-user">
      <div><a href="profile.html?uid=${userData.uid}" style="font-weight:700;color:var(--ink)">${userData.name || userData.email}</a></div>
      <div class="role">${ROLE_LABELS[userData.role] || userData.role}</div>
    </div>
    <button class="btn-logout" id="__logout">ログアウト</button>` : ''}`;
  document.body.insertBefore(bar, document.body.firstChild);
  const lo = document.getElementById('__logout'); if (lo) lo.onclick = logout;
}

function gateShell(icon, title, message, buttonsHtml) {
  document.body.innerHTML = `
    <div style="display:flex;align-items:center;justify-content:center;min-height:100vh;background:#F5F3EF;font-family:'Noto Sans JP',sans-serif;padding:20px;">
      <div style="background:#fff;border-radius:14px;border:1px solid #E5E0D8;padding:36px 32px;text-align:center;max-width:420px;box-shadow:0 4px 20px rgba(0,0,0,0.06);">
        <div style="font-size:34px;margin-bottom:14px;">${icon}</div>
        <div style="font-size:16px;font-weight:800;color:#3A342B;margin-bottom:10px;">${title}</div>
        <div style="font-size:13px;color:#6B6459;line-height:1.9;margin-bottom:22px;">${message}</div>
        ${buttonsHtml}
      </div>
    </div>`;
}

function showFatal(message) {
  gateShell('🔒', 'アクセスできません', message,
    `<button onclick="location.href='login.html'" style="padding:10px 24px;background:#B08D3F;color:#fff;border:none;border-radius:8px;font-size:14px;font-weight:700;cursor:pointer;font-family:inherit;">ログイン画面へ</button>`);
}

function showPending() {
  gateShell('⏳', '承認待ちです',
    'メール認証は完了しています。<br>現在、事務局の承認をお待ちいただいている状態です。<br>承認が完了しましたらご利用いただけます。',
    `<button id="__logout2" style="padding:10px 24px;background:#fff;border:1.5px solid #E5E0D8;color:#6B6459;border-radius:8px;font-size:14px;font-weight:700;cursor:pointer;font-family:inherit;">ログアウト</button>`);
  const b = document.getElementById('__logout2'); if (b) b.onclick = logout;
}

