/* =========================================================================
 * PWA 輔助腳本（一般 script，不依賴 CDN，離線時也能執行）
 *  - 註冊 Service Worker 與新版本更新提示
 *  - 「安裝 App」按鈕（Chrome / Edge / Android 的 beforeinstallprompt）
 *  - iOS Safari 加入主畫面教學提示
 *  - 離線 / 連線狀態提示與 3D 場景載入失敗偵測
 * ========================================================================= */
(function () {
  'use strict';

  var banner = document.getElementById('pwa-banner');
  var bannerText = document.getElementById('pwa-banner-text');
  var bannerBtn = document.getElementById('pwa-banner-btn');
  var bannerClose = document.getElementById('pwa-banner-close');
  var bannerTimer = 0;
  var bannerAction = null;

  function showBanner(text, actionLabel, action, autoHideMs) {
    bannerText.textContent = text;
    bannerAction = action || null;
    if (actionLabel && action) {
      bannerBtn.textContent = actionLabel;
      bannerBtn.classList.remove('hidden');
    } else {
      bannerBtn.classList.add('hidden');
    }
    banner.classList.add('show');
    clearTimeout(bannerTimer);
    if (autoHideMs) bannerTimer = setTimeout(hideBanner, autoHideMs);
  }
  function hideBanner() { banner.classList.remove('show'); }
  bannerBtn.addEventListener('click', function () { if (bannerAction) bannerAction(); });
  bannerClose.addEventListener('click', hideBanner);

  /* ---------- Service Worker ---------- */
  var isSecure = location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1';
  if ('serviceWorker' in navigator && isSecure) {
    window.addEventListener('load', function () {
      navigator.serviceWorker.register('./sw.js').then(function (reg) {
        // 已有等待中的新版本
        if (reg.waiting && navigator.serviceWorker.controller) promptUpdate(reg.waiting);
        reg.addEventListener('updatefound', function () {
          var sw = reg.installing;
          if (!sw) return;
          sw.addEventListener('statechange', function () {
            if (sw.state === 'installed') {
              if (navigator.serviceWorker.controller) promptUpdate(sw);
              else showBanner('✅ 已可離線使用：資源已快取完成', null, null, 3500);
            }
          });
        });
        // 每小時檢查一次是否有新版
        setInterval(function () { reg.update(); }, 60 * 60 * 1000);
      }).catch(function (err) { console.warn('Service Worker 註冊失敗：', err); });

      var refreshing = false;
      navigator.serviceWorker.addEventListener('controllerchange', function () {
        if (refreshing) return;
        refreshing = true;
        location.reload();
      });
    });
  }

  function promptUpdate(worker) {
    showBanner('🌱 森林有新版本可用', '立即更新', function () {
      worker.postMessage('SKIP_WAITING');
      hideBanner();
    });
  }

  /* ---------- 安裝按鈕 ---------- */
  var installBtn = document.getElementById('btn-install');
  var deferredPrompt = null;

  window.addEventListener('beforeinstallprompt', function (e) {
    e.preventDefault();
    deferredPrompt = e;
    installBtn.classList.remove('hidden');
  });

  installBtn.addEventListener('click', function () {
    if (deferredPrompt) {
      deferredPrompt.prompt();
      deferredPrompt.userChoice.finally(function () {
        deferredPrompt = null;
        installBtn.classList.add('hidden');
      });
    } else if (isIOS()) {
      showIosHint();
    }
  });

  window.addEventListener('appinstalled', function () {
    installBtn.classList.add('hidden');
    showBanner('🎉 已安裝到裝置，可從主畫面直接開啟', null, null, 4000);
  });

  /* ---------- iOS：無 beforeinstallprompt，顯示加入主畫面教學 ---------- */
  function isIOS() {
    return /iphone|ipad|ipod/i.test(navigator.userAgent) ||
      (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  }
  function isStandalone() {
    return window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;
  }
  function showIosHint() {
    showBanner('📲 點 Safari 下方「分享」→「加入主畫面」即可安裝', null, null, 7000);
  }
  if (isIOS() && !isStandalone()) {
    installBtn.classList.remove('hidden');
  }

  /* ---------- 網路狀態 ---------- */
  window.addEventListener('offline', function () { showBanner('📴 目前離線：已快取的森林仍可繼續探索', null, null, 4000); });
  window.addEventListener('online', function () { showBanner('📶 已恢復連線', null, null, 2500); });

  /* ---------- 3D 場景載入失敗偵測（首次造訪就離線、CDN 被擋或 WebGL 不支援） ---------- */
  setTimeout(function () {
    if (window.__forestReady) return;
    var btn = document.getElementById('btn-start-experience');
    if (!btn) return;
    var gl = null;
    try { gl = document.createElement('canvas').getContext('webgl2') || document.createElement('canvas').getContext('webgl'); } catch (e) {}
    btn.textContent = gl
      ? '⚠️ 3D 資源載入逾時，請確認網路後重新整理'
      : '⚠️ 此瀏覽器不支援 WebGL，無法顯示 3D 場景';
    btn.disabled = false;
    btn.onclick = function () { location.reload(); };
  }, 20000);
})();
