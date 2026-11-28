# Delta Oyun — Supabase depolamalı sürüm

Bu sürüm, oyun listesini Supabase veritabanında; yüklenen HTML/PC oyun dosyalarını Supabase Storage içinde saklamak üzere hazırlanmıştır.

## 1. Supabase SQL kurulumu
1. Supabase projenizde **SQL Editor** bölümünü açın.
2. **New query** seçin.
3. `SUPABASE_KURULUM.sql` dosyasının içeriğini yapıştırın.
4. **Run** düğmesine basın.

Bu işlem `delta_games` tablosunu ve `delta-game-files` adlı herkese açık oyun dosyası bucket'ını oluşturur. Oyun dosyaları ziyaretçiler tarafından görüntülenip indirilebilir; yazma/silme işlemleri sunucu anahtarıyla yapılır.

## 2. Render Environment Variables
Aşağıdaki değişkenleri Render > Environment bölümüne ekleyin:

- `ADMIN_USERNAME` = yönetici kullanıcı adınız
- `ADMIN_PASSWORD` = güçlü ve benzersiz yönetici şifreniz
- `SUPABASE_URL` = `https://PROJE_KIMLIGINIZ.supabase.co` biçimindeki Project URL
- `SUPABASE_SERVICE_ROLE_KEY` = Supabase Settings > API Keys içindeki **Secret / service_role** sunucu anahtarı

ÖNEMLİ: `SUPABASE_SERVICE_ROLE_KEY` gizli anahtardır. Asla GitHub'a, HTML dosyasına veya sohbete koymayın. Yalnızca Render'ın Environment alanına ekleyin. Publishable key bu sunucu uygulaması için kullanılmaz.

Ayrıca:
- `NODE_ENV` = `production`
- `SUPABASE_BUCKET` = `delta-game-files` (isteğe bağlı; varsayılan budur)

## 3. Render ayarları
- Language: Node
- Branch: main
- Root Directory: `delta_oyun_sunuculu`
- Build Command: `npm install`
- Start Command: `npm start`

## Dosya sınırı
Bu kurulumda uygulama yükleme sınırı 50 MB'dır. Supabase Free Storage'ın standart yükleme sınırına uygun tutulmuştur. 50 MB üzerindeki dosyalar kabul edilmez. Ücretsiz planın depolama/aktarim kotaları da geçerlidir.

## Güvenlik ve test
SQL'i çalıştırmadan ve Render'da gizli değişkenleri eklemeden Deploy etmeyin. Deploy sonrası yönetici girişi, oyun ekleme, tarayıcı oyunu açma, PC dosyası indirme ve oyun silme işlemlerini test edin. Yükleme ve indirme uçları bu sürümde sunucu üzerinden çalışır.
