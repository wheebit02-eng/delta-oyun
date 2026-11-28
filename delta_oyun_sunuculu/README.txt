# Delta Oyun — Yönetici girişli sunuculu sürüm

## İlk kurulum
1. Node.js 18 veya üzerini kur.
2. ZIP'i çıkar ve bu klasörde terminal aç.
3. `npm install` çalıştır.
4. Yönetici bilgilerini ortam değişkeni olarak ayarla:
   - Windows PowerShell:
     `$env:ADMIN_USERNAME="deltaadmin"`
     `$env:ADMIN_PASSWORD="Buraya-uzun-ve-tahmin-edilemez-bir-sifre-yaz"`
   - macOS/Linux:
     `export ADMIN_USERNAME="deltaadmin"`
     `export ADMIN_PASSWORD="Buraya-uzun-ve-tahmin-edilemez-bir-sifre-yaz"`
5. `npm start` çalıştır.
6. `http://localhost:3000` adresini açıp Yönetim bölümüne gir.

## Özellikler
- Hazır örnek oyunlar kaldırılmıştır.
- Oyun listesi ve yüklenen dosyalar sunucuda tutulur; ziyaretçiler aynı kataloğu görür.
- Yönetim paneli sunucu tarafında doğrulanan yönetici hesabıyla korunur.
- Yönetici oturumu 12 saat sonra sona erer; oturum çerezi HttpOnly ve SameSite=Strict'tir.
- Başarısız giriş denemeleri IP başına 15 dakikalık pencerede 8 denemeyle sınırlandırılır.
- Yüklenen tek HTML oyunları açılabilir; PC dosyaları indirilebilir.

## İnternette yayınlama
Bu klasörün tamamını Node.js destekleyen, kalıcı disk sunan bir hosting'e yükle. `ADMIN_USERNAME` ve `ADMIN_PASSWORD` değerlerini hosting sağlayıcısının gizli ortam değişkenleri ayarından tanımla; parolayı koda veya herkese açık dosyaya yazma. `NODE_ENV=production` ayarla ve HTTPS kullan. Uygulamayı internete açmadan önce güvenilir hosting, yedekleme ve dosya boyutu/depolama limitlerini kontrol et.

Yalnızca dağıtım hakkına sahip olduğun dosyaları yükle. Dosya başına yükleme sınırı 300 MB'dır.

## Bu ZIP sürümündeki düzeltme
- Yönetim sayfası açıldığında yönetici oturumu `/api/admin/session` üzerinden kontrol edilir.
- Oturum yoksa yönetici giriş formu görünür; oturum doğrulanırsa oyun ekleme/silme paneli görünür.
- Yönetici oturum durumu tarayıcıda varsayılmak yerine sunucudan alınır.
- Yönetim formundaki hatalı başlık kapanışı düzeltildi.
