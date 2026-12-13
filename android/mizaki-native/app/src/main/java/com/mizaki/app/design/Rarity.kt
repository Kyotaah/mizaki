package com.mizaki.app.design

enum class Rarity(val key: String) {
    Common("common"), Uncommon("uncommon"), Rare("rare"), Epic("epic"),
    Legendary("legendary"), Mythical("mythical"), Secret("secret"), Limited("limited"), Unknown("");

    companion object {
        fun from(value: String?) = entries.firstOrNull { it.key == value?.trim()?.lowercase() && it != Unknown } ?: Unknown
    }

    /** Card tint (--rar in pages.css). */
    fun color(t: Tokens, accentText: Long): Long = when (this) {
        Common -> t.gray; Uncommon -> t.green; Rare -> t.blue; Epic -> t.purple
        Legendary -> t.orange; Limited -> t.pink; Mythical -> t.indigo; Secret -> t.red
        Unknown -> accentText
    }

    /** Chip background base colour: like the card tint, except Legendary uses yellow. */
    fun chipBase(t: Tokens, accentText: Long): Long = if (this == Legendary) t.yellow else color(t, accentText)

    /** Rarity chip text. Light theme darkens green and gold the way the CSS does. */
    fun chipText(t: Tokens, accentText: Long): Long = when {
        this == Uncommon && t.isLight -> 0xFF1F8A3B
        this == Legendary -> if (t.isLight) 0xFFA06800 else t.yellow
        this == Common || this == Unknown -> accentText
        else -> color(t, accentText)
    }

    /** Chip background percent (green 18, rare 20, epic 20, legendary 20, limited 20, mythical 22, secret 18). */
    val chipPercent: Int get() = when (this) {
        Uncommon, Secret -> 18
        Mythical -> 22
        Rare, Epic, Legendary, Limited -> 20
        else -> 0
    }

    /** Rozaki paid on unlock (ACHIEVEMENT_REWARDS in src/lib/rozaki.ts; the database pays the real amount). */
    val reward: Int get() = when (this) {
        Common -> 25; Uncommon -> 50; Rare -> 100; Epic -> 200
        Legendary -> 500; Mythical -> 1000; Secret -> 300; Limited -> 300; Unknown -> 25
    }
}

object Glyphs {
    private val URL = Regex("^https?://\\S+$", RegexOption.IGNORE_CASE)

    fun isImageUrl(value: String?) = value != null && URL.matches(value.trim())

    /** Port of glyphNameFor: `glyph:<name>`, an old single character, or the medal fallback. */
    fun nameFor(value: String?): String {
        val raw = (value ?: "").trim()
        if (raw.startsWith("glyph:")) {
            val name = raw.substring(6)
            if (GlyphData.glyphs.containsKey(name)) return name
        }
        val plain = raw.replace("️", "")
        val key = plain.codePoints().toArray().joinToString("-") { Integer.toHexString(it).uppercase() }
        return GlyphData.legacy[key] ?: "medal"
    }
}
