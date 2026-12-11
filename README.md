# Obsidian Key

Cassaforte delle password per il telefono: nomi utente, email, password e note di ogni app o sito.

- **Tutto in locale**: la cassaforte è salvata nella memoria dell'app, cifrata con AES-256-GCM. La chiave si ricava
  dalla password principale (PBKDF2-SHA256, 600.000 passaggi) e non viene mai salvata. Niente account, niente server.
- **Backup**: un file `.okey` cifrato con la password principale, da salvare dove si vuole.
- **Android**: guscio WebView in `android/` che apre la pagina pubblicata su GitHub Pages e si aggiorna da solo;
  blocca screenshot e anteprima nelle app recenti.

## Comandi
- Prova in locale: `powershell -ExecutionPolicy Bypass -File serve.ps1` → http://localhost:8110
- Pubblica: `powershell -ExecutionPolicy Bypass -File tools\publish.ps1 "Descrizione"`
- Icone: `powershell -ExecutionPolicy Bypass -File tools\icone.ps1`
- APK: `powershell -ExecutionPolicy Bypass -File android\build.ps1` (con `-Release` lo pubblica su GitHub)
