# النشر
اللعبة ملفات ثابتة: يرفع محتوى `dist/` فقط، على جذر نطاق أو نطاق فرعي.

```bash
npm ci && npm test && npm run build
rsync -av --delete dist/ user@server:/var/www/joudcraft/   # مجلد مخصص للعبة
```

## Nginx
```nginx
server {
    listen 80;
    server_name joud.example.com;
    root /var/www/joudcraft;
    index index.html;

    location /assets/ { add_header Cache-Control "public, max-age=31536000, immutable"; }
    location = /sw.js { add_header Cache-Control "no-cache"; }
    location = /manifest.webmanifest {
        types { }
        default_type application/manifest+json;
        add_header Cache-Control "no-cache";
    }
    location / {
        add_header Cache-Control "no-cache";
        try_files $uri $uri/ =404;
    }
}
```
ثم HTTPS: `sudo certbot --nginx -d joud.example.com`

العوالم مرتبطة بعنوان الموقع، فصدّرها قبل تغيير النطاق.
