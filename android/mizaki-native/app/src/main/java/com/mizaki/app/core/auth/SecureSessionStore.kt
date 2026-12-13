package com.mizaki.app.core.auth

import android.content.Context
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.util.Base64
import java.security.KeyStore
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec
import org.json.JSONObject

/** Persists the session encrypted with a non-exportable Android Keystore AES-GCM key. */
class SecureSessionStore(context: Context) {
    private val prefs = context.applicationContext.getSharedPreferences("mizaki_secure", Context.MODE_PRIVATE)

    fun load(): Session? {
        val stored = prefs.getString(KEY_BLOB, null) ?: return null
        return try {
            val raw = Base64.decode(stored, Base64.NO_WRAP)
            val iv = raw.copyOfRange(0, IV_BYTES)
            val cipher = Cipher.getInstance(TRANSFORM)
            cipher.init(Cipher.DECRYPT_MODE, key(), GCMParameterSpec(TAG_BITS, iv))
            val plain = String(cipher.doFinal(raw, IV_BYTES, raw.size - IV_BYTES), Charsets.UTF_8)
            val o = JSONObject(plain)
            Session(
                accessToken = o.getString("a"),
                refreshToken = o.getString("r"),
                expiresAtEpochSec = o.getLong("e"),
                userId = o.getString("u"),
                email = if (o.has("m")) o.getString("m") else null,
            )
        } catch (_: Exception) {
            // Key lost (for example after a restore) or data corrupted: start signed out.
            clear()
            null
        }
    }

    fun save(session: Session) {
        val o = JSONObject()
            .put("a", session.accessToken).put("r", session.refreshToken)
            .put("e", session.expiresAtEpochSec).put("u", session.userId)
        session.email?.let { o.put("m", it) }
        val cipher = Cipher.getInstance(TRANSFORM)
        cipher.init(Cipher.ENCRYPT_MODE, key())
        val encrypted = cipher.doFinal(o.toString().toByteArray(Charsets.UTF_8))
        prefs.edit().putString(KEY_BLOB, Base64.encodeToString(cipher.iv + encrypted, Base64.NO_WRAP)).apply()
    }

    fun clear() {
        prefs.edit().remove(KEY_BLOB).apply()
    }

    private fun key(): SecretKey {
        val ks = KeyStore.getInstance("AndroidKeyStore").apply { load(null) }
        (ks.getKey(ALIAS, null) as? SecretKey)?.let { return it }
        val gen = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore")
        gen.init(
            KeyGenParameterSpec.Builder(ALIAS, KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT)
                .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
                .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
                .setKeySize(256)
                .build()
        )
        return gen.generateKey()
    }

    private companion object {
        const val ALIAS = "mizaki_session_key"
        const val KEY_BLOB = "session_blob"
        const val TRANSFORM = "AES/GCM/NoPadding"
        const val IV_BYTES = 12
        const val TAG_BITS = 128
    }
}

class KeystoreSessionStorage(private val store: SecureSessionStore) : SessionStorage {
    override fun load() = store.load()
    override fun save(session: Session) = store.save(session)
    override fun clear() = store.clear()
}
