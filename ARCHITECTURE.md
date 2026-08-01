# Architecture

## Sınırlar

`@hanbey/wayfinder` tek NPM paketidir. CMS; tenant, kullanıcı, mağaza, kategori, yetki ve ticari verilerin sahibidir. Backend, izole edilmiş tek bir AVM belgesini SDK'ya verir. SDK yalnızca harita geometrisi, Three.js görüntüleme, seçim, filtreleme, kamera ve kullanıcı etkileşimini yönetir.

```text
CMS backend → MapDocument → MapState → WayfinderMap → Three.js + HTML labels
```

Editor aynı ortak `MapDocument` tiplerini kullanır ancak ziyaretçi motorundan ayrı bir paket girişidir:

```text
CMS React shell → WayfinderEditor → SVG + browser APIs → MapDocument → WayfinderMap preview
```

`@hanbey/wayfinder/editor` Three.js import etmez. Arka plan dosyaları editor yaşam döngüsünde tutulur; poligonlar ekran pikseli yerine görsel oranını koruyan normalize plan koordinatlarında saklanır. `externalStoreId` yalnız CMS kaydına dış referanstır. Tenant, mağaza içeriği, yetki ve kalıcı kayıt CMS/backend sınırında kalır.

Dedektörler küçük `RegionDetector` sözleşmesini paylaşır. Plan analizi renkli dolgulu görüntüleri `ColorRegionDetector`'a, düşük renk çeşitliliğine sahip siyah-beyaz çizimleri `LineBoundaryDetector`'a yönlendirir. Çizgi yöntemi düşük çözünürlüklü çalışma kopyasında adaptif duvar maskesi üretir ve 0/2/4/6/8 piksel kapatma seviyelerini karşılaştırır. Her iki yöntem de görev kuyruğuna düzenli aralıklarla kontrol bırakır; sonuçlar belgeye yazılmadan önce kullanıcı onayı bekleyen geçici adaylardır.

Semantik metin katmanı geometri adaylarından ayrıdır. `TextRecognitionProvider` sözleşmesi framework bağımsızdır; editor çekirdeği belirli bir OCR servisine veya kütüphanesine bağlanmaz. Metinler SVG vektör `<text>`, isteğe bağlı dış OCR sağlayıcısı veya manuel etiket aracıyla gelir; sınıflandırma yapılandırılabilir sözlük ve plan koordinat eşleştirmesiyle `SemanticSuggestion` üretir. Öneriler `EditorSessionMetadata` içinde tutulur ve onaylanmadan `MapDocument`'e girmez. Raster OCR self-hosted / tenant entegrasyonudur.

Veri hiyerarşisi `Venue → Buildings → Floors → Spaces` modelini destekler. Belge üzerinde `venueId` bulunur; binalar venue'ye, katlar binaya, alanlar kata referans verir. Tüm koordinatlar kapalı mekâna ait yerel plan birimleridir. `Space`, mağaza dış referansı için `externalStoreId`, geriye uyumlu `storeId`, ayrıca `labelPoint` ve çoklu `entrances` taşır.

`MapState`, doğrulanmış belge ile seçim/kat/filtre durumunu tarayıcıdan bağımsız yönetir. `WayfinderMap`, Three.js kaynaklarının ve DOM yaşam döngüsünün tek sahibidir. `load()` önce eski geometriyi temizler; `destroy()` animasyonu, gözlemciyi, event handler'ları, kontrolleri, geometrileri, materyalleri ve DOM katmanlarını bırakır.

## Şema sürümü

İlk sürüm yalnızca `schemaVersion: "1.0"` kabul eder. Geriye dönük uyumsuz veri değişiklikleri yeni major şema sürümü gerektirir. Public TypeScript API'si paket semver'i ile sürümlenir.

## Sonraki aşamalar, bu sürümün dışında

- NestJS entegrasyonu ve PostgreSQL tabloları
- PDF, DWG ve IFC import sistemi
- Pin ve bağlantı noktası yerleştirme
- Rota algoritması ile asansör/merdiven bağlantıları
- React için aynı paket içinde ince wrapper
- NPM yayınlama otomasyonu
- Fotogerçekçi modeller ve ileri gerçek 3D bina katmanları

Bu başlıklar doğrulanmış ürün ihtiyacından önce çekirdeğe soyutlama veya bağımlılık eklenmesini gerektirmez.
