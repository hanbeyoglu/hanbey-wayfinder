# Architecture

## Sınırlar

`@hanbey/wayfinder` tek NPM paketidir. CMS; tenant, kullanıcı, mağaza, kategori, yetki ve ticari verilerin sahibidir. Backend, izole edilmiş tek bir AVM belgesini SDK'ya verir. SDK yalnızca harita geometrisi, Three.js görüntüleme, seçim, filtreleme, kamera ve kullanıcı etkileşimini yönetir.

```text
CMS backend → MapDocument → MapState → WayfinderMap → Three.js + HTML labels
```

Veri hiyerarşisi `Venue → Buildings → Floors → Spaces` modelini destekler. Belge üzerinde `venueId` bulunur; binalar venue'ye, katlar binaya, alanlar kata referans verir. Tüm koordinatlar kapalı mekâna ait yerel metre koordinatlarıdır. `Space`, gelecekte mağaza ilişkisi ve yönlendirme için `storeId`, `labelPoint` ve çoklu `entrances` taşır.

`MapState`, doğrulanmış belge ile seçim/kat/filtre durumunu tarayıcıdan bağımsız yönetir. `WayfinderMap`, Three.js kaynaklarının ve DOM yaşam döngüsünün tek sahibidir. `load()` önce eski geometriyi temizler; `destroy()` animasyonu, gözlemciyi, event handler'ları, kontrolleri, geometrileri, materyalleri ve DOM katmanlarını bırakır.

## Şema sürümü

İlk sürüm yalnızca `schemaVersion: "1.0"` kabul eder. Geriye dönük uyumsuz veri değişiklikleri yeni major şema sürümü gerektirir. Public TypeScript API'si paket semver'i ile sürümlenir.

## Sonraki aşamalar, bu sürümün dışında

- NestJS entegrasyonu ve PostgreSQL tabloları
- PDF, DWG ve IFC import sistemi
- Harita editörü ve pin yerleştirme
- Rota algoritması ile asansör/merdiven bağlantıları
- React için aynı paket içinde ince wrapper
- NPM yayınlama otomasyonu
- Fotogerçekçi modeller ve ileri gerçek 3D bina katmanları

Bu başlıklar doğrulanmış ürün ihtiyacından önce çekirdeğe soyutlama veya bağımlılık eklenmesini gerektirmez.
