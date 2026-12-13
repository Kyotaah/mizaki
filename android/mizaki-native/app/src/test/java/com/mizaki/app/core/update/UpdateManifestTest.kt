package com.mizaki.app.core.update

import org.junit.Assert.assertEquals
import org.junit.Assert.assertThrows
import org.junit.Test

class UpdateManifestTest {
    private val checksum = "a".repeat(64)

    @Test
    fun parsesOfficialReleaseManifest() {
        val update = UpdateManifest.parse(
            """
            {
              "versionCode": 1002,
              "versionName": "0.2.0",
              "notes": "Profile improvements",
              "apkUrl": "https://github.com/Kyotaah/mizaki/releases/download/android-v0.2.0/mizaki-native-release.apk",
              "sha256": "$checksum"
            }
            """.trimIndent()
        )

        assertEquals(1002, update.versionCode)
        assertEquals("0.2.0", update.versionName)
        assertEquals("Profile improvements", update.notes)
        assertEquals(checksum, update.sha256)
    }

    @Test
    fun rejectsUntrustedDownloadHost() {
        val json = """
            {
              "versionCode": 1002,
              "versionName": "0.2.0",
              "notes": "",
              "apkUrl": "https://example.com/mizaki-native-release.apk",
              "sha256": "$checksum"
            }
        """.trimIndent()

        assertThrows(IllegalArgumentException::class.java) { UpdateManifest.parse(json) }
    }

    @Test
    fun rejectsInvalidChecksum() {
        val json = """
            {
              "versionCode": 1002,
              "versionName": "0.2.0",
              "notes": "",
              "apkUrl": "https://github.com/Kyotaah/mizaki/releases/download/android-v0.2.0/mizaki-native-release.apk",
              "sha256": "not-a-checksum"
            }
        """.trimIndent()

        assertThrows(IllegalArgumentException::class.java) { UpdateManifest.parse(json) }
    }
}
