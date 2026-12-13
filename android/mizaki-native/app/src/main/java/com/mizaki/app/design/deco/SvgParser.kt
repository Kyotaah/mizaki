package com.mizaki.app.design.deco

/** One element of an SVG fragment. Text nodes are ignored: the decoration artwork has none. */
class SvgElement(val tag: String, val attrs: Map<String, String>, val children: List<SvgElement>) {
    val id: String? get() = attrs["id"]
    val classes: List<String> get() = attrs["class"]?.split(' ')?.filter { it.isNotEmpty() } ?: emptyList()
    override fun toString(): String = "<$tag ${attrs.entries.joinToString(" ") { "${it.key}=\"${it.value}\"" }}>"
}

/**
 * A small parser for the machine-written SVG fragments in decorations.json.
 * It is not a general XML parser: it expects well-formed markup with double-quoted attributes.
 */
object SvgParser {
    fun parse(markup: String): List<SvgElement> {
        val roots = mutableListOf<MutableList<SvgElement>>(mutableListOf())
        val open = ArrayDeque<Pair<String, Map<String, String>>>()
        var i = 0
        val n = markup.length
        while (i < n) {
            val lt = markup.indexOf('<', i)
            if (lt < 0) break
            if (markup.startsWith("</", lt)) {
                val gt = markup.indexOf('>', lt)
                require(gt > 0) { "Unclosed tag at $lt" }
                val (tag, attrs) = open.removeLastOrNull() ?: error("Unexpected closing tag at $lt")
                // Not removeLast(): with compileSdk 35 that resolves to java.util.List.removeLast (Java 21),
                // which does not exist on JDK 17 or on Android before 15.
                val children = roots.removeAt(roots.lastIndex)
                roots.last().add(SvgElement(tag, attrs, children))
                i = gt + 1
                continue
            }
            // Read the tag name.
            var p = lt + 1
            while (p < n && !markup[p].isWhitespace() && markup[p] != '>' && markup[p] != '/') p++
            val tag = markup.substring(lt + 1, p)
            val attrs = linkedMapOf<String, String>()
            // Attributes, respecting quotes so a '>' inside a value cannot end the tag.
            while (true) {
                while (p < n && markup[p].isWhitespace()) p++
                require(p < n) { "Unclosed tag <$tag" }
                val c = markup[p]
                if (c == '>' || c == '/') break
                val eq = markup.indexOf('=', p)
                require(eq > 0) { "Bad attribute in <$tag" }
                val name = markup.substring(p, eq).trim()
                require(markup[eq + 1] == '"') { "Attribute $name of <$tag must be double-quoted" }
                val end = markup.indexOf('"', eq + 2)
                require(end > 0) { "Unclosed attribute $name of <$tag" }
                attrs[name] = unescape(markup.substring(eq + 2, end))
                p = end + 1
            }
            if (markup[p] == '/') {
                val gt = markup.indexOf('>', p)
                roots.last().add(SvgElement(tag, attrs, emptyList()))
                i = gt + 1
            } else {
                open.addLast(tag to attrs) // kotlin-arraydeque
                roots.add(mutableListOf())
                i = p + 1
            }
        }
        require(open.isEmpty()) { "Unclosed element <${open.last().first}>" }
        return roots.single()
    }

    private fun unescape(s: String): String =
        if ('&' !in s) s else s.replace("&quot;", "\"").replace("&#x27;", "'").replace("&#39;", "'")
            .replace("&lt;", "<").replace("&gt;", ">").replace("&amp;", "&")
}
