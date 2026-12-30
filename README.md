# Kirana PDF Master 1.0
Developer: KIRANA CANTIK

## Menjalankan
- Lokal: `python3 -m http.server 8000`, buka http://localhost:8000 (jangan klik ganda index.html).
- GitHub Pages: unggah semua isi folder ke repositori, lalu Settings > Pages > Deploy from a branch.
- PWA: buka sekali saat online, lalu pilih "Pasang aplikasi" atau "Tambahkan ke layar utama".
- File uji: assets/contoh.pdf
- Setelah mengubah kode, naikkan versi `kirana-v1` di service-worker.js.

## APK (Capacitor)
Salin file web ke folder `www`, lalu:
`npm i @capacitor/core @capacitor/cli @capacitor/android`
`npx cap init "Kirana PDF Master" com.kirana.pdfmaster --web-dir www`
`npx cap add android && npx cap open android`
Unduh dan bagikan file perlu diuji di WebView; kemungkinan butuh plugin Filesystem dan Share.

## Sinkron Gist
Buat token di github.com/settings/tokens dengan izin `gist`, isi di menu Catatan. Token tidak disimpan. Catat ID Gist untuk perangkat lain.

## Workflow GitHub
1. Buat manual `.github/workflows/extract-zip.yml` dan `build-apk.yml` di repositori.
2. Settings > Actions > General > Workflow permissions: Read and write.
3. Unggah ZIP ke root. File diekstrak otomatis, lalu APK dibangun.
4. Ambil APK di tab Actions > Build APK > Artifacts (versi debug).

## Keterbatasan
Impor Office/HTML hanya mengambil teks. Belum ada deteksi tepi otomatis dan pemasangan sandi PDF. Suara mungkin tidak jalan di APK.
Aplikasi dan workflow belum diuji dijalankan.
