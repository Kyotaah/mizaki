package com.mizaki.app.design

import java.io.File

/**
 * Reads the website's own source files so the tests can prove Android and web agree.
 * Gradle runs unit tests from the module folder, so walk up until the repo root (the one with src/styles/tokens.css).
 * If the files are missing the tests fail on purpose: a silent skip would hide drift.
 */
object WebSources {
    private val root: File by lazy {
        var dir: File? = File(System.getProperty("user.dir")).absoluteFile
        while (dir != null && !File(dir, "src/styles/tokens.css").isFile) dir = dir.parentFile
        checkNotNull(dir) { "Could not find the website sources (src/styles/tokens.css) above ${System.getProperty("user.dir")}" }
    }

    fun read(relative: String): String = File(root, relative).also { check(it.isFile) { "Missing web file: $relative" } }.readText()
}

/** The declarations of tokens.css, resolved per theme the way the browser resolves them. */
object CssTokens {
    private val blockRe = Regex("""(:root[^{]*)\{([^}]*)}""")
    private val declRe = Regex("""--([a-z0-9-]+)\s*:\s*([^;]+);""")

    private val blocks: Map<String, Map<String, String>> by lazy {
        val out = linkedMapOf<String, MutableMap<String, String>>()
        for (m in blockRe.findAll(WebSources.read("src/styles/tokens.css"))) {
            val selector = m.groupValues[1].trim()
            val decls = out.getOrPut(selector) { linkedMapOf() }
            // The @supports fallback repeats :root; the first block is the real one.
            for (d in declRe.findAll(m.groupValues[2])) decls.putIfAbsent(d.groupValues[1], d.groupValues[2].trim())
        }
        out
    }

    private fun theme(id: String): Map<String, String> {
        val base = blocks.getValue(":root")
        return if (id == "dark") base else base + blocks.getValue(":root[data-theme=\"$id\"]")
    }

    fun value(themeId: String, name: String): String =
        checkNotNull(theme(themeId)[name]) { "tokens.css has no --$name for $themeId" }

    /** `#rrggbb` or `rgba(r, g, b, a)` as ARGB. */
    fun color(themeId: String, name: String): Long {
        val v = value(themeId, name)
        Regex("""^#([0-9a-fA-F]{6})$""").find(v)?.let { return 0xFF000000 or it.groupValues[1].toLong(16) }
        val m = Regex("""^rgba\(\s*(\d+),\s*(\d+),\s*(\d+),\s*([0-9.]+)\s*\)$""").find(v)
            ?: error("Unsupported colour for --$name: $v")
        val (r, g, b) = m.groupValues.drop(1).take(3).map { it.toInt() }
        return rgba(r, g, b, m.groupValues[4].toDouble())
    }

    fun px(name: String): Int = value("dark", name).removeSuffix("px").toInt()
    fun ms(name: String): Int = value("dark", name).removeSuffix("ms").toInt()
}
