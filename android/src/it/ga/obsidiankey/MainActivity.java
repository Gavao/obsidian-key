package it.ga.obsidiankey;

import android.app.Activity;
import android.app.DownloadManager;
import android.content.BroadcastReceiver;
import android.content.ClipData;
import android.content.ClipDescription;
import android.content.ClipboardManager;
import android.content.ContentValues;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.os.PersistableBundle;
import android.provider.MediaStore;
import android.provider.Settings;
import android.view.WindowManager;
import android.webkit.JavascriptInterface;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import android.content.SharedPreferences;
import android.hardware.biometrics.BiometricManager;
import android.hardware.biometrics.BiometricPrompt;
import android.os.CancellationSignal;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyPermanentlyInvalidatedException;
import android.security.keystore.KeyProperties;
import android.util.Base64;

import org.json.JSONObject;

import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.security.KeyStore;

import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;

/**
 * Guscio Android di Obsidian Key: una WebView che mostra l'app web pubblicata su GitHub Pages.
 * La cassaforte resta nella memoria della WebView, sempre cifrata con la password principale.
 * Qui c'è solo ciò che la WebView da sola non sa fare: bloccare screenshot e anteprima nelle app recenti,
 * copiare una password segnandola come "sensibile" e cancellarla dagli appunti, salvare e condividere
 * il backup, scegliere il file da ripristinare, aprire un sito nel browser, il tasto Indietro e
 * l'aggiornamento dell'APK stesso.
 */
public class MainActivity extends Activity {
    private static final String HOST = "gavao.github.io";
    private static final String HOME = "https://" + HOST + "/obsidian-key/";
    private static final String OFFLINE_PAGE = "<html><body style='background:#07060b;color:#eeeaf8;"
            + "font-family:sans-serif;text-align:center;padding:40% 24px'>"
            + "<p>Per il primo avvio Obsidian Key ha bisogno della connessione a internet.</p>"
            + "<p><a href='" + HOME + "' style='color:#c4b5fd'>Riprova</a></p></body></html>";
    private static final String FILE_DIR = Environment.DIRECTORY_DOWNLOADS + "/ObsidianKey";
    private static final int PICK_FILE = 1;

    private WebView web;
    private ValueCallback<Uri[]> fileCallback;

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        // niente screenshot, registrazioni dello schermo né anteprima nelle app recenti
        getWindow().setFlags(WindowManager.LayoutParams.FLAG_SECURE, WindowManager.LayoutParams.FLAG_SECURE);
        getWindow().setStatusBarColor(0xFF07060B);
        getWindow().setNavigationBarColor(0xFF0A0810);

        web = new WebView(this);
        web.setBackgroundColor(0xFF07060B);
        setContentView(web);

        WebSettings settings = web.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        settings.setSaveFormData(false);

        web.addJavascriptInterface(new Bridge(), "Android");
        web.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                if (HOST.equals(request.getUrl().getHost())) return false;
                openExternal(request.getUrl());
                return true;
            }

            // Solo se l'app non è mai stata aperta online: dopo, la serve il service worker.
            @Override
            public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
                if (request.isForMainFrame()) view.loadDataWithBaseURL(HOME, OFFLINE_PAGE, "text/html", "utf-8", null);
            }
        });
        web.setWebChromeClient(new WebChromeClient() {
            // <input type="file">: il backup da ripristinare.
            @Override
            public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback, FileChooserParams params) {
                if (fileCallback != null) fileCallback.onReceiveValue(null);
                fileCallback = callback;
                Intent pick = new Intent(Intent.ACTION_GET_CONTENT).addCategory(Intent.CATEGORY_OPENABLE).setType("*/*");
                try {
                    startActivityForResult(pick, PICK_FILE);
                } catch (Exception e) {
                    fileCallback = null;
                    callback.onReceiveValue(null);
                }
                return true;
            }
        });

        web.loadUrl(HOME);
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        if (requestCode != PICK_FILE || fileCallback == null) return;
        Uri picked = resultCode == RESULT_OK && data != null ? data.getData() : null;
        fileCallback.onReceiveValue(picked == null ? null : new Uri[]{picked});
        fileCallback = null;
    }

    /** Tasto Indietro: prima chiude la finestra aperta, poi torna alla cassaforte, infine esce. */
    @Override
    public void onBackPressed() {
        web.evaluateJavascript("window.appBack ? window.appBack() : false", handled -> {
            if ("true".equals(handled)) return;
            finish();
        });
    }

    private void openExternal(Uri uri) {
        try {
            startActivity(new Intent(Intent.ACTION_VIEW, uri));
        } catch (Exception ignored) {
            // nessuna app in grado di aprirlo
        }
    }

    /**
     * Scarica il nuovo APK con il gestore download di Android e, finito, apre l'installazione.
     * La prima volta Android chiede di consentire a Obsidian Key di installare app.
     */
    private void startUpdate(String url) {
        if (!getPackageManager().canRequestPackageInstalls()) {
            startActivity(new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                    Uri.parse("package:" + getPackageName())));
            return;
        }
        DownloadManager downloads = getSystemService(DownloadManager.class);
        java.io.File old = new java.io.File(getExternalFilesDir(Environment.DIRECTORY_DOWNLOADS), "ObsidianKey-update.apk");
        if (old.exists()) old.delete();
        long id = downloads.enqueue(new DownloadManager.Request(Uri.parse(url))
                .setTitle("Aggiornamento Obsidian Key")
                .setMimeType("application/vnd.android.package-archive")
                .setDestinationInExternalFilesDir(this, Environment.DIRECTORY_DOWNLOADS, "ObsidianKey-update.apk")
                .setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE));

        BroadcastReceiver done = new BroadcastReceiver() {
            @Override
            public void onReceive(Context context, Intent intent) {
                if (intent.getLongExtra(DownloadManager.EXTRA_DOWNLOAD_ID, -1) != id) return;
                unregisterReceiver(this);
                Uri apk = downloads.getUriForDownloadedFile(id);
                if (apk == null) return;
                startActivity(new Intent(Intent.ACTION_VIEW)
                        .setDataAndType(apk, "application/vnd.android.package-archive")
                        .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK));
            }
        };
        IntentFilter filter = new IntentFilter(DownloadManager.ACTION_DOWNLOAD_COMPLETE);
        if (Build.VERSION.SDK_INT >= 33) registerReceiver(done, filter, Context.RECEIVER_EXPORTED);
        else registerReceiver(done, filter);
    }

    // ------------------------------------------------------------ sblocco con l'impronta
    // La password principale viene cifrata con una chiave AES dell'Android Keystore (hardware sicuro del telefono)
    // che si può usare solo dopo aver riconosciuto un'impronta, e che Android cancella se si aggiunge
    // un'impronta nuova. Il risultato cifrato sta nelle preferenze private dell'app.
    private static final String CHIAVE_BIO = "obsidian-key-impronta";

    private SharedPreferences prefs() { return getSharedPreferences("impronta", MODE_PRIVATE); }

    private SecretKey chiaveBio(boolean nuova) throws Exception {
        KeyStore ks = KeyStore.getInstance("AndroidKeyStore");
        ks.load(null);
        if (!nuova && ks.containsAlias(CHIAVE_BIO)) return (SecretKey) ks.getKey(CHIAVE_BIO, null);
        if (ks.containsAlias(CHIAVE_BIO)) ks.deleteEntry(CHIAVE_BIO);
        KeyGenParameterSpec.Builder b = new KeyGenParameterSpec.Builder(CHIAVE_BIO,
                KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT)
                .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
                .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
                .setUserAuthenticationRequired(true)
                .setInvalidatedByBiometricEnrollment(true);
        if (Build.VERSION.SDK_INT >= 30) b.setUserAuthenticationParameters(0, KeyProperties.AUTH_BIOMETRIC_STRONG);
        KeyGenerator kg = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore");
        kg.init(b.build());
        return kg.generateKey();
    }

    private void cancellaBio() {
        prefs().edit().clear().apply();
        try {
            KeyStore ks = KeyStore.getInstance("AndroidKeyStore");
            ks.load(null);
            if (ks.containsAlias(CHIAVE_BIO)) ks.deleteEntry(CHIAVE_BIO);
        } catch (Exception ignored) {
            // niente da cancellare
        }
    }

    private void js(String codice) { runOnUiThread(() -> web.evaluateJavascript(codice, null)); }

    private interface DopoImpronta { void ok(Cipher cipher) throws Exception; }

    /** Mostra la finestra dell'impronta; se va bene passa il cifrario sbloccato. */
    private void chiediImpronta(Cipher cipher, String sottotitolo, DopoImpronta dopo) {
        BiometricPrompt prompt = new BiometricPrompt.Builder(this)
                .setTitle("Obsidian Key")
                .setSubtitle(sottotitolo)
                .setNegativeButton("Usa la password", getMainExecutor(), (d, w) -> js("window.bioAnnullato && bioAnnullato()"))
                .build();
        prompt.authenticate(new BiometricPrompt.CryptoObject(cipher), new CancellationSignal(), getMainExecutor(),
                new BiometricPrompt.AuthenticationCallback() {
                    @Override
                    public void onAuthenticationSucceeded(BiometricPrompt.AuthenticationResult result) {
                        try {
                            dopo.ok(result.getCryptoObject().getCipher());
                        } catch (Exception e) {
                            js("window.bioFatto && bioFatto(false, 'errore')");
                        }
                    }

                    @Override
                    public void onAuthenticationError(int code, CharSequence msg) {
                        js("window.bioAnnullato && bioAnnullato()");
                    }
                });
    }

    /** Funzioni native richiamabili dall'app web come window.Android. */
    private class Bridge {
        /** C'è un'impronta registrata sul telefono e il sensore funziona? */
        @JavascriptInterface
        public boolean biometricAvailable() {
            BiometricManager bm = getSystemService(BiometricManager.class);
            if (bm == null) return false;
            int r = Build.VERSION.SDK_INT >= 30 ? bm.canAuthenticate(BiometricManager.Authenticators.BIOMETRIC_STRONG) : bm.canAuthenticate();
            return r == BiometricManager.BIOMETRIC_SUCCESS;
        }

        @JavascriptInterface
        public boolean biometricEnabled() { return prefs().contains("dati"); }

        /** Attiva lo sblocco con l'impronta: cifra la password principale dopo aver riconosciuto il dito. */
        @JavascriptInterface
        public void biometricEnroll(String password) {
            runOnUiThread(() -> {
                try {
                    Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
                    cipher.init(Cipher.ENCRYPT_MODE, chiaveBio(true));
                    chiediImpronta(cipher, "Appoggia il dito per attivare l'impronta", c -> {
                        byte[] dati = c.doFinal(password.getBytes(StandardCharsets.UTF_8));
                        prefs().edit().putString("dati", Base64.encodeToString(dati, Base64.NO_WRAP))
                                .putString("iv", Base64.encodeToString(c.getIV(), Base64.NO_WRAP)).apply();
                        js("window.bioFatto && bioFatto(true)");
                    });
                } catch (Exception e) {
                    js("window.bioFatto && bioFatto(false, 'errore')");
                }
            });
        }

        /** Sblocco: dopo l'impronta restituisce la password principale all'app (window.bioPassword). */
        @JavascriptInterface
        public void biometricUnlock() {
            runOnUiThread(() -> {
                try {
                    byte[] iv = Base64.decode(prefs().getString("iv", ""), Base64.NO_WRAP);
                    byte[] dati = Base64.decode(prefs().getString("dati", ""), Base64.NO_WRAP);
                    Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
                    cipher.init(Cipher.DECRYPT_MODE, chiaveBio(false), new GCMParameterSpec(128, iv));
                    chiediImpronta(cipher, "Sblocca la cassaforte", c -> {
                        String pw = new String(c.doFinal(dati), StandardCharsets.UTF_8);
                        js("window.bioPassword && bioPassword(" + JSONObject.quote(pw) + ")");
                    });
                } catch (KeyPermanentlyInvalidatedException e) {
                    cancellaBio();   // è stata aggiunta un'impronta nuova: per sicurezza si riattiva con la password
                    js("window.bioFatto && bioFatto(false, 'nuova-impronta')");
                } catch (Exception e) {
                    js("window.bioFatto && bioFatto(false, 'errore')");
                }
            });
        }

        @JavascriptInterface
        public void biometricDisable() { cancellaBio(); }

        @JavascriptInterface
        public String appVersion() {
            try {
                return getPackageManager().getPackageInfo(getPackageName(), 0).versionName;
            } catch (Exception e) {
                return "0";
            }
        }

        @JavascriptInterface
        public void installUpdate(String url) {
            runOnUiThread(() -> startUpdate(url));
        }

        /** Copia una password negli appunti segnandola come sensibile: Android non la mostra nell'anteprima. */
        @JavascriptInterface
        public boolean copySecret(String text) {
            try {
                ClipboardManager cm = getSystemService(ClipboardManager.class);
                ClipData clip = ClipData.newPlainText("Obsidian Key", text);
                PersistableBundle extras = new PersistableBundle();
                extras.putBoolean(Build.VERSION.SDK_INT >= 33 ? ClipDescription.EXTRA_IS_SENSITIVE : "android.content.extra.IS_SENSITIVE", true);
                clip.getDescription().setExtras(extras);
                cm.setPrimaryClip(clip);
                return true;
            } catch (Exception e) {
                return false;
            }
        }

        /** Svuota gli appunti (30 secondi dopo la copia). */
        @JavascriptInterface
        public void clearClipboard() {
            runOnUiThread(() -> {
                try {
                    ClipboardManager cm = getSystemService(ClipboardManager.class);
                    if (Build.VERSION.SDK_INT >= 28) cm.clearPrimaryClip();
                    else cm.setPrimaryClip(ClipData.newPlainText("", ""));
                } catch (Exception ignored) {
                    // niente da fare
                }
            });
        }

        /** Apre il sito di un account nel browser del telefono (solo indirizzi http/https). */
        @JavascriptInterface
        public void openUrl(String url) {
            Uri uri = Uri.parse(url);
            if (!"https".equals(uri.getScheme()) && !"http".equals(uri.getScheme())) return;
            runOnUiThread(() -> openExternal(uri));
        }

        /** Salva il backup (già cifrato) in Download/ObsidianKey e lo passa al menu di condivisione. */
        @JavascriptInterface
        public boolean shareFile(String name, String mime, String content) {
            try {
                ContentValues values = new ContentValues();
                values.put(MediaStore.MediaColumns.DISPLAY_NAME, name);
                values.put(MediaStore.MediaColumns.MIME_TYPE, mime);
                values.put(MediaStore.MediaColumns.RELATIVE_PATH, FILE_DIR);
                Uri target = getContentResolver().insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values);
                try (OutputStream out = getContentResolver().openOutputStream(target, "wt")) {
                    out.write(content.getBytes(StandardCharsets.UTF_8));
                }
                Intent send = new Intent(Intent.ACTION_SEND).setType(mime)
                        .putExtra(Intent.EXTRA_STREAM, target).putExtra(Intent.EXTRA_SUBJECT, name)
                        .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                runOnUiThread(() -> startActivity(Intent.createChooser(send, name)
                        .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)));
                return true;
            } catch (Exception e) {
                return false;
            }
        }
    }
}
