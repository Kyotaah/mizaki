package com.mizaki.app.design.deco

import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.int
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonPrimitive

/** One avatar decoration: shop details plus the SVG for the layer behind the photo and the one in front. */
class DecorationItem(
    val id: String,
    val name: String,
    val kind: String,
    /** A CSS colour, or the word "accent" for the decoration that follows the user's accent. */
    val tone: String,
    val price: Int,
    val blurb: String,
    val backSvg: String?,
    val frontSvg: String?,
) {
    val animated: Boolean get() = kind == "animated"
}

/** Everything in assets/decorations/decorations.json, parsed once. */
class DecorationPack(val order: List<String>, val items: Map<String, DecorationItem>, val anim: AnimTable) {
    operator fun get(id: String?): DecorationItem? = id?.let { items[it] }

    companion object {
        fun parse(text: String): DecorationPack {
            val root = Json.parseToJsonElement(text).jsonObject
            val items = root.getValue("items").jsonObject.mapValues { (_, v) ->
                val o = v.jsonObject
                fun str(k: String) = o.getValue(k).jsonPrimitive.content
                fun layer(k: String) = o[k]?.takeIf { it !is JsonNull }?.jsonPrimitive?.content
                DecorationItem(str("id"), str("name"), str("kind"), str("tone"), o.getValue("price").jsonPrimitive.int, str("blurb"), layer("back"), layer("front"))
            }
            return DecorationPack(root.getValue("order").jsonArray.map { it.jsonPrimitive.content }, items, AnimTable.from(root.getValue("anim").jsonObject))
        }
    }
}
