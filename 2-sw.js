/* اباظة أوتو تريدنج — ساعات الفنيين
   Service worker: بيخلي التطبيق يفتح ويشتغل من غير نت بعد أول زيارة.
   الملف ده لازم يتحط في جذر الموقع جنب index.html (مثلاً /sw.js).

   VERSION: غيّره لما تتغيّر السطور اللي هنا (منطق الكاش نفسه).
   محتوى التطبيق (index.html) بيتحدّث لوحده في كل زيارة والنت شغال،
   فمش محتاج تغيّر VERSION لما يتغير التطبيق بس.
*/
var VERSION = 'abaza-v1';
var CORE = ['./', './index.html'];

self.addEventListener('install', function (e) {
  e.waitUntil(
    caches.open(VERSION).then(function (c) {
      return c.addAll(CORE.map(function (u) {
        return new Request(u, { cache: 'reload' });
      }));
    }).then(function () { return self.skipWaiting(); })
  );
});

self.addEventListener('activate', function (e) {
  e.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(keys.map(function (k) {
        if (k !== VERSION && k.indexOf('abaza-') === 0) return caches.delete(k);
      }));
    }).then(function () { return self.clients.claim(); })
  );
});

var OFFLINE_HTML = '<!doctype html><html lang="ar" dir="rtl"><meta charset="utf-8">' +
  '<meta name="viewport" content="width=device-width,initial-scale=1">' +
  '<title>مش متصل</title><body style="font-family:system-ui,Tahoma;padding:32px;text-align:center;color:#1f2937">' +
  '<h2>التطبيق لسه مش محفوظ على الجهاز</h2>' +
  '<p>افتح الصفحة مرة واحدة والنت شغال، وبعد كده هتفتح من غير نت عادي.</p></body></html>';

function buildId(html) {
  var m = /name="abaza-build" content="([^"]+)"/.exec(html || '');
  return m ? m[1] : '';
}

function tellClients() {
  return self.clients.matchAll({ type: 'window' }).then(function (cs) {
    cs.forEach(function (c) { c.postMessage({ type: 'app-update' }); });
  });
}

self.addEventListener('message', function (e) {
  var d = e.data || {};
  if (d.type !== 'get-build') return;
  e.waitUntil(caches.open(VERSION).then(function (c) {
    return c.match('./index.html');
  }).then(function (r) {
    return r ? r.text() : '';
  }).then(function (t) {
    var port = e.ports && e.ports[0];
    if (port) port.postMessage({ type: 'build', id: buildId(t) });
  }).catch(function () {}));
});

self.addEventListener('fetch', function (e) {
  var req = e.request;
  if (req.method !== 'GET') return;
  var url = new URL(req.url);
  if (url.origin !== location.origin) return;

  /* فتح الصفحة: بنجيب المحفوظ فورًا (سريع وبيشتغل أوفلاين)، وفي نفس الوقت
     بنجيب النسخة اللي على السيرفر. لو النسخة اتغيّرت، بنحدّث الكاش وبنبلّغ
     الصفحة المفتوحة إن فيه نسخة جديدة. */
  if (req.mode === 'navigate') {
    var open = caches.open(VERSION);
    var fresh = fetch(req, { cache: 'no-store' }).then(function (res) {
      if (!res || !res.ok) return false;
      return open.then(function (c) {
        return c.match('./index.html').then(function (old) {
          return Promise.all([old ? old.text() : '', res.clone().text()]).then(function (t) {
            return c.put('./index.html', res.clone()).then(function () {
              if (t[0] && buildId(t[0]) !== buildId(t[1])) return tellClients();
            });
          });
        });
      }).then(function () { return true; });
    }).catch(function () { return false; });
    e.waitUntil(fresh);
    e.respondWith(open.then(function (c) {
      return c.match('./index.html').then(function (hit) {
        if (hit) return hit;
        return fresh.then(function () { return c.match('./index.html'); }).then(function (h) {
          return h || new Response(OFFLINE_HTML, {
            status: 200,
            headers: { 'Content-Type': 'text/html; charset=utf-8' }
          });
        });
      });
    }));
    return;
  }

  /* باقي ملفات نفس الموقع: من الكاش الأول وبعدين الشبكة. */
  e.respondWith(
    caches.match(req).then(function (hit) {
      return hit || fetch(req).then(function (res) {
        if (res && res.ok && res.type === 'basic') {
          var copy = res.clone();
          caches.open(VERSION).then(function (c) { c.put(req, copy); });
        }
        return res;
      });
    })
  );
});
