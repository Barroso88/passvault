package com.barroso88.passvault.autofill;

import android.app.KeyguardManager;
import android.content.Context;
import android.content.SharedPreferences;
import android.os.Build;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.util.AtomicFile;
import java.io.File;
import java.io.FileOutputStream;
import java.nio.ByteBuffer;
import java.nio.charset.StandardCharsets;
import java.security.Key;
import java.security.KeyFactory;
import java.security.KeyPairGenerator;
import java.security.KeyStore;
import java.security.PublicKey;
import java.security.spec.MGF1ParameterSpec;
import java.security.spec.X509EncodedKeySpec;
import java.util.Collections;
import java.util.HashSet;
import java.util.Set;
import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;
import javax.crypto.spec.OAEPParameterSpec;
import javax.crypto.spec.PSource;
import javax.crypto.spec.SecretKeySpec;

/**
 * Copy of the logins kept for filling other apps. Anyone may lock it (a public key), but opening it
 * needs a key that never leaves the phone's secure hardware and works only just after the
 * fingerprint, face or PIN was accepted.
 */
final class VaultStore {
    static final int UNLOCK_SECONDS = 20;
    private static final String KEY_ALIAS = "passvault_autofill";
    private static final byte FORMAT = 1;
    private static final OAEPParameterSpec OAEP = new OAEPParameterSpec("SHA-256", "MGF1", MGF1ParameterSpec.SHA1, PSource.PSpecified.DEFAULT);
    private static final String RSA = "RSA/ECB/OAEPWithSHA-256AndMGF1Padding";

    private final Context context;

    VaultStore(Context context) {
        this.context = context.getApplicationContext();
    }

    private AtomicFile file() {
        return new AtomicFile(new File(context.getNoBackupFilesDir(), "autofill.bin"));
    }

    private SharedPreferences prefs() {
        return context.getSharedPreferences("autofill", Context.MODE_PRIVATE);
    }

    boolean deviceIsSecure() {
        KeyguardManager keyguard = (KeyguardManager) context.getSystemService(Context.KEYGUARD_SERVICE);
        return keyguard != null && keyguard.isDeviceSecure();
    }

    boolean exists() {
        return !owner().isEmpty() && file().getBaseFile().exists();
    }

    /** The account whose logins are kept here, or empty. */
    String owner() {
        return prefs().getString("owner", "");
    }

    void save(String owner, String entries) throws Exception {
        KeyGenerator generator = KeyGenerator.getInstance("AES");
        generator.init(256);
        SecretKey secret = generator.generateKey();

        Cipher wrap = Cipher.getInstance(RSA);
        wrap.init(Cipher.ENCRYPT_MODE, publicKey(), OAEP);
        byte[] wrapped = wrap.doFinal(secret.getEncoded());

        Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
        cipher.init(Cipher.ENCRYPT_MODE, secret);
        byte[] iv = cipher.getIV();
        byte[] sealed = cipher.doFinal(entries.getBytes(StandardCharsets.UTF_8));

        ByteBuffer data = ByteBuffer.allocate(1 + 2 + wrapped.length + 1 + iv.length + sealed.length);
        data.put(FORMAT).putShort((short) wrapped.length).put(wrapped).put((byte) iv.length).put(iv).put(sealed);
        AtomicFile file = file();
        FileOutputStream out = file.startWrite();
        try {
            out.write(data.array());
            file.finishWrite(out);
        } catch (Exception e) {
            file.failWrite(out);
            throw e;
        }
        SharedPreferences.Editor editor = prefs().edit();
        if (!owner.equals(owner())) editor.clear();
        editor.putString("owner", owner).apply();
    }

    /** Works only within UNLOCK_SECONDS of the user proving who they are. */
    String open() throws Exception {
        ByteBuffer data = ByteBuffer.wrap(file().readFully());
        if (data.get() != FORMAT) throw new IllegalStateException("format");
        byte[] wrapped = new byte[data.getShort()];
        data.get(wrapped);
        byte[] iv = new byte[data.get()];
        data.get(iv);
        byte[] sealed = new byte[data.remaining()];
        data.get(sealed);

        Key key = keyStore().getKey(KEY_ALIAS, null);
        if (key == null) throw new IllegalStateException("key");
        Cipher unwrap = Cipher.getInstance(RSA);
        unwrap.init(Cipher.DECRYPT_MODE, key, OAEP);
        SecretKey secret = new SecretKeySpec(unwrap.doFinal(wrapped), "AES");
        Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
        cipher.init(Cipher.DECRYPT_MODE, secret, new GCMParameterSpec(128, iv));
        return new String(cipher.doFinal(sealed), StandardCharsets.UTF_8);
    }

    void clear() {
        file().delete();
        prefs().edit().clear().apply();
        try {
            keyStore().deleteEntry(KEY_ALIAS);
        } catch (Exception ignored) {
            // Without the file the key opens nothing.
        }
    }

    /** Entries that the user chose before for this site or app, although their address differs. */
    Set<String> linked(String place) {
        return new HashSet<>(prefs().getStringSet("link:" + place, Collections.emptySet()));
    }

    void link(String place, String entryId) {
        Set<String> ids = linked(place);
        ids.add(entryId);
        prefs().edit().putStringSet("link:" + place, ids).apply();
    }

    private static KeyStore keyStore() throws Exception {
        KeyStore store = KeyStore.getInstance("AndroidKeyStore");
        store.load(null);
        return store;
    }

    private static PublicKey publicKey() throws Exception {
        KeyStore store = keyStore();
        if (!store.containsAlias(KEY_ALIAS)) {
            KeyGenParameterSpec.Builder spec = new KeyGenParameterSpec.Builder(KEY_ALIAS, KeyProperties.PURPOSE_DECRYPT)
                .setKeySize(2048)
                .setDigests(KeyProperties.DIGEST_SHA256, KeyProperties.DIGEST_SHA1)
                .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_RSA_OAEP)
                .setUserAuthenticationRequired(true);
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                spec.setUserAuthenticationParameters(UNLOCK_SECONDS, KeyProperties.AUTH_BIOMETRIC_STRONG | KeyProperties.AUTH_DEVICE_CREDENTIAL);
            } else {
                spec.setUserAuthenticationValidityDurationSeconds(UNLOCK_SECONDS);
            }
            KeyPairGenerator generator = KeyPairGenerator.getInstance(KeyProperties.KEY_ALGORITHM_RSA, "AndroidKeyStore");
            generator.initialize(spec.build());
            generator.generateKeyPair();
        }
        // Rebuilt outside the key store, where locking needs no fingerprint.
        byte[] encoded = store.getCertificate(KEY_ALIAS).getPublicKey().getEncoded();
        return KeyFactory.getInstance("RSA").generatePublic(new X509EncodedKeySpec(encoded));
    }
}
