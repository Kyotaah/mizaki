package com.mizaki.app

import java.io.File
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * compileSdk 35 declares the Java 21 sequenced-collection methods on java.util.List (removeLast, removeFirst,
 * addFirst, addLast, getFirst, getLast, reversed). Kotlin prefers a member over its own extension, so calling
 * them on a MutableList compiles fine but throws NoSuchMethodError on JDK 17 and on Android before 15.
 * This test fails the build if one slips back in.
 *
 * kotlin.collections.ArrayDeque has its own addFirst/addLast/removeFirst/removeLast members, so it is safe;
 * a line that uses one must say so with the marker comment  // kotlin-arraydeque
 */
class NewerJavaApiGuardTest {
    private val risky = Regex("""\.(removeLast|removeFirst|addFirst|addLast|getFirst|getLast|reversed)\(""")

    private fun moduleDir(): File {
        var dir: File? = File(System.getProperty("user.dir")).absoluteFile
        while (dir != null && !File(dir, "src/main/java").isDirectory) dir = dir.parentFile
        return checkNotNull(dir) { "Could not find src/main/java above ${System.getProperty("user.dir")}" }
    }

    @Test fun mainSourcesAvoidJava21ListMethods() {
        val hits = mutableListOf<String>()
        File(moduleDir(), "src/main/java").walkTopDown().filter { it.isFile && it.extension == "kt" }.forEach { file ->
            file.readLines().forEachIndexed { index, line ->
                if (risky.containsMatchIn(line) && !line.contains("// kotlin-arraydeque")) hits += "${file.name}:${index + 1}: ${line.trim()}"
            }
        }
        assertTrue("Java 21 list methods found (use removeAt, lastOrNull or asReversed instead):\n" + hits.joinToString("\n"), hits.isEmpty())
    }
}
