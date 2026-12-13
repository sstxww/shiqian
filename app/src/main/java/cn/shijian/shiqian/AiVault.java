package cn.shijian.shiqian;

import android.content.Context;
import android.content.SharedPreferences;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.util.Base64;

import java.nio.charset.StandardCharsets;
import java.security.KeyStore;
import java.util.Arrays;
import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;

/** Separate from the AgentRouter login vault. Only the native HTTP worker can read keys. */
final class AiVault {
    private static final String ALIAS = "cn.shijian.shiqian.ai.v1";
    private final SharedPreferences prefs;

    AiVault(Context context) { prefs = context.getSharedPreferences("ai_keys", Context.MODE_PRIVATE); }

    static boolean validId(String id) { return id != null && id.matches("[a-f0-9]{32}"); }

    boolean has(String id, String base) {
        return validId(id) && AiProtocol.validBase(base) && base.equals(prefs.getString(id + ".base", "")) && prefs.contains(id);
    }

    boolean remove(String id) {
        return validId(id) && prefs.edit().remove(id).remove(id + ".iv").remove(id + ".base").commit();
    }

    private SecretKey key(boolean create) throws Exception {
        KeyStore store = KeyStore.getInstance("AndroidKeyStore");
        store.load(null);
        if (store.containsAlias(ALIAS)) return (SecretKey) store.getKey(ALIAS, null);
        if (!create) throw new IllegalStateException();
        KeyGenerator gen = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore");
        gen.init(new KeyGenParameterSpec.Builder(ALIAS, KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT)
                .setBlockModes(KeyProperties.BLOCK_MODE_GCM).setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
                .setKeySize(256).build());
        return gen.generateKey();
    }

    void save(String id, String base, String token) throws Exception {
        if (!validId(id) || !AiProtocol.validBase(base) || !token.matches("[!-~]{1,4096}")) throw new IllegalArgumentException();
        Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
        cipher.init(Cipher.ENCRYPT_MODE, key(true));
        cipher.updateAAD((id + base).getBytes(StandardCharsets.UTF_8));
        byte[] bytes = token.getBytes(StandardCharsets.UTF_8);
        try {
            if (!prefs.edit().putString(id, Base64.encodeToString(cipher.doFinal(bytes), Base64.NO_WRAP))
                    .putString(id + ".iv", Base64.encodeToString(cipher.getIV(), Base64.NO_WRAP))
                    .putString(id + ".base", base).commit()) throw new IllegalStateException();
        } finally { Arrays.fill(bytes, (byte)0); }
    }

    String read(String id, String base) throws Exception {
        if (!has(id, base)) throw new IllegalStateException();
        Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
        cipher.init(Cipher.DECRYPT_MODE, key(false), new GCMParameterSpec(128,
                Base64.decode(prefs.getString(id + ".iv", ""), Base64.NO_WRAP)));
        cipher.updateAAD((id + base).getBytes(StandardCharsets.UTF_8));
        byte[] bytes = cipher.doFinal(Base64.decode(prefs.getString(id, ""), Base64.NO_WRAP));
        try { return new String(bytes, StandardCharsets.UTF_8); }
        finally { Arrays.fill(bytes, (byte)0); }
    }
}
