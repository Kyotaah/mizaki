package com.mizaki.app

import java.io.File
import javax.xml.parsers.DocumentBuilderFactory
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import org.w3c.dom.Element

/**
 * Android silently ignores a component that is missing from AndroidManifest.xml: startForegroundService on an
 * undeclared service just returns null and the feature never runs. On Android 14 a foreground service that uses a
 * type also has to declare that type in the manifest. Nothing in a JVM test or the compiler notices either mistake,
 * so this reads the manifest and the sources and compares them.
 */
class ManifestDeclaresComponentsTest {
    private val androidNs = "http://schemas.android.com/apk/res/android"
    private val componentBase = Regex("""^\s*(?:abstract\s+|open\s+)?class\s+(\w+)\s*(?:\([^)]*\))?\s*:\s*(Service|NotificationListenerService|LifecycleService|JobService|BroadcastReceiver|ComponentActivity|Activity|AppCompatActivity)\s*\(""")

    private fun moduleDir(): File {
        var dir: File? = File(System.getProperty("user.dir")).absoluteFile
        while (dir != null && !File(dir, "src/main/AndroidManifest.xml").isFile) dir = dir.parentFile
        return checkNotNull(dir) { "Could not find src/main/AndroidManifest.xml above ${System.getProperty("user.dir")}" }
    }

    private fun manifest(): Element {
        val factory = DocumentBuilderFactory.newInstance().apply { isNamespaceAware = true }
        return factory.newDocumentBuilder().parse(File(moduleDir(), "src/main/AndroidManifest.xml")).documentElement
    }

    /** Declared component class names, made absolute with the manifest package (namespace). */
    private fun declared(tag: String): Map<String, Element> {
        val result = mutableMapOf<String, Element>()
        val nodes = manifest().getElementsByTagName(tag)
        for (i in 0 until nodes.length) {
            val el = nodes.item(i) as Element
            val name = el.getAttributeNS(androidNs, "name")
            result[name.removePrefix("com.mizaki.app").removePrefix(".")] = el
        }
        return result
    }

    private fun sourceComponents(): Map<String, String> {
        val found = mutableMapOf<String, String>()
        File(moduleDir(), "src/main/java").walkTopDown().filter { it.isFile && it.extension == "kt" }.forEach { file ->
            val root = File(moduleDir(), "src/main/java/com/mizaki/app")
            val rel = file.parentFile.relativeTo(root).path.replace(File.separatorChar, '.')
            file.readLines().forEach { line ->
                componentBase.find(line)?.let { m ->
                    val cls = m.groupValues[1]
                    found[(if (rel.isBlank() || rel == ".") "" else "$rel.") + cls] = m.groupValues[2]
                }
            }
        }
        return found
    }

    @Test fun everyServiceReceiverAndActivityInSourceIsDeclared() {
        val services = declared("service").keys
        val receivers = declared("receiver").keys
        val activities = declared("activity").keys
        val missing = sourceComponents().filter { (name, base) ->
            when (base) {
                "BroadcastReceiver" -> name !in receivers
                "ComponentActivity", "Activity", "AppCompatActivity" -> name !in activities
                else -> name !in services
            }
        }
        assertTrue("Declared in source but missing from AndroidManifest.xml (Android silently ignores them): $missing", missing.isEmpty())
    }

    @Test fun foregroundServicesDeclareTheirTypeAndPurpose() {
        // ActivityMonitorService calls startForeground(..., FOREGROUND_SERVICE_TYPE_SPECIAL_USE) on Android 14+.
        val source = File(moduleDir(), "src/main/java/com/mizaki/app/presence/ActivityMonitorService.kt").readText()
        if (!source.contains("FOREGROUND_SERVICE_TYPE_SPECIAL_USE")) return
        val el = declared("service")["presence.ActivityMonitorService"]
        assertTrue("ActivityMonitorService is not declared", el != null)
        assertEquals("specialUse", el!!.getAttributeNS(androidNs, "foregroundServiceType"))
        assertEquals("false", el.getAttributeNS(androidNs, "exported"))
        val props = el.getElementsByTagName("property")
        val names = (0 until props.length).map { (props.item(it) as Element).getAttributeNS(androidNs, "name") }
        assertTrue("special-use services must state why (PROPERTY_SPECIAL_USE_FGS_SUBTYPE)", "android.app.PROPERTY_SPECIAL_USE_FGS_SUBTYPE" in names)
        val perms = manifest().getElementsByTagName("uses-permission")
        val granted = (0 until perms.length).map { (perms.item(it) as Element).getAttributeNS(androidNs, "name") }
        assertTrue("android.permission.FOREGROUND_SERVICE_SPECIAL_USE" in granted)
        assertTrue("android.permission.FOREGROUND_SERVICE" in granted)
    }

    @Test fun onlySystemBoundListenerIsExported() {
        // Exported components are reachable by other apps. The listener must be protected by the system-only permission.
        val listener = declared("service")["presence.MusicMediaSessionListener"]
        assertTrue("MusicMediaSessionListener is not declared", listener != null)
        assertEquals("android.permission.BIND_NOTIFICATION_LISTENER_SERVICE", listener!!.getAttributeNS(androidNs, "permission"))
        declared("service").filterKeys { it != "presence.MusicMediaSessionListener" }.forEach { (name, el) ->
            assertEquals("$name should not be exported", "false", el.getAttributeNS(androidNs, "exported"))
        }
    }
}
