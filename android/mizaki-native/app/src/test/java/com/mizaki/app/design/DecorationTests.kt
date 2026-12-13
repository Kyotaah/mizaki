package com.mizaki.app.design

import com.mizaki.app.design.deco.Affine
import com.mizaki.app.design.deco.DecorationPack
import com.mizaki.app.design.deco.SvgElement
import com.mizaki.app.design.deco.SvgPaint
import com.mizaki.app.design.deco.SvgParser
import com.mizaki.app.design.deco.SvgValues
import java.io.File
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

private val packFile: File by lazy {
    var dir: File? = File(System.getProperty("user.dir")).absoluteFile
    while (dir != null && !File(dir, "src/main/assets/decorations/decorations.json").isFile) dir = dir.parentFile
    checkNotNull(dir) { "decorations.json not found above ${System.getProperty("user.dir")}" }
    File(dir, "src/main/assets/decorations/decorations.json")
}
private val pack: DecorationPack by lazy { DecorationPack.parse(packFile.readText()) }

class SvgParserTest {
    @Test fun parsesNestingSelfClosingAndEntities() {
        val roots = SvgParser.parse("""<g transform="translate(1 2)"><circle r="3" fill="#fff"/><path d="M0 0" style="--t:6s"></path></g><defs><linearGradient id="a&amp;b"></linearGradient></defs>""")
        assertEquals(2, roots.size)
        val g = roots[0]
        assertEquals("g", g.tag); assertEquals(2, g.children.size)
        assertEquals("circle", g.children[0].tag); assertEquals("3", g.children[0].attrs["r"])
        assertEquals("--t:6s", g.children[1].attrs["style"])
        assertEquals("a&b", roots[1].children[0].id)
    }

    @Test fun greaterThanInsideAValueDoesNotEndTheTag() {
        assertEquals("a>b", SvgParser.parse("""<g data-x="a>b"></g>""").single().attrs["data-x"])
    }

    @Test fun classesSplitOnSpaces() {
        assertEquals(listOf("d-spin", "d-rev"), SvgParser.parse("""<g class="d-spin  d-rev"></g>""").single().classes)
    }
}

class SvgValuesTest {
    @Test fun transformsCompose() {
        val m = SvgValues.transform("translate(10 20) rotate(90) scale(2)")
        // scale first, then rotate, then translate: (1,0) -> (2,0) -> (0,2) -> (10,22)
        assertEquals(10.0, m.mapX(1.0, 0.0), 1e-9); assertEquals(22.0, m.mapY(1.0, 0.0), 1e-9)
        assertTrue(SvgValues.transform(null).isIdentity)
    }

    @Test fun rotateAboutAPoint() {
        val m = SvgValues.transform("rotate(180 5 5)")
        assertEquals(10.0, m.mapX(0.0, 0.0), 1e-9); assertEquals(10.0, m.mapY(0.0, 0.0), 1e-9)
    }

    @Test fun singleArgumentScaleIsUniform() {
        val m = SvgValues.transform("scale(3)")
        assertEquals(Affine.scale(3.0, 3.0), m)
    }

    @Test fun paints() {
        assertEquals(SvgPaint.None, SvgValues.paint("none", 0))
        assertEquals(SvgPaint.Ref("bg"), SvgValues.paint("url(#bg)", 0))
        assertEquals(SvgPaint.Solid(0xFFFFC83DL), SvgValues.paint("#ffc83d", 0))
        assertEquals(SvgPaint.Solid(0xFFFFFFFFL), SvgValues.paint("#fff", 0))
        assertEquals(SvgPaint.Solid(0xFFB8A2FFL), SvgValues.paint("var(--accent)", 0xFFB8A2FFL))
        assertNull(SvgValues.paint(null, 0))
        assertNull(SvgValues.paint("rainbow", 0))
    }

    @Test fun hslMatchesTheBrowser() {
        assertEquals(0xFFFF0000L, SvgValues.color("hsl(0 100% 50%)", 0))
        assertEquals(0xFF00FF00L, SvgValues.color("hsl(120 100% 50%)", 0))
        assertEquals(0xFF0000FFL, SvgValues.color("hsl(240, 100%, 50%)", 0))
        assertEquals(0xFF808080L, SvgValues.color("hsl(0 0% 50%)", 0))
    }

    @Test fun styleAndSeconds() {
        val s = SvgValues.style("--t: 4.5s; --d:1.2s;stroke:#fff")
        assertEquals(4.5, SvgValues.seconds(s["--t"], 6.0), 1e-9)
        assertEquals(1.2, SvgValues.seconds(s["--d"], 0.0), 1e-9)
        assertEquals(6.0, SvgValues.seconds(null, 6.0), 1e-9)
        assertEquals(0.25, SvgValues.seconds("250ms", 0.0), 1e-9)
    }
}

class DecorationPackTest {
    private val allowedTags = setOf("g", "defs", "stop", "filter", "feGaussianBlur", "circle", "ellipse", "path", "linearGradient", "radialGradient", "clipPath", "rect", "line")
    private val allowedAttrs = setOf(
        "offset", "stop-color", "stop-opacity", "id", "x", "y", "width", "height", "stdDeviation", "cx", "cy", "r", "fx", "fy", "fill", "stroke",
        "stroke-width", "opacity", "filter", "rx", "ry", "d", "stroke-linecap", "transform", "stroke-opacity", "stroke-linejoin", "style", "clip-path",
        "stroke-dasharray", "class", "gradientUnits", "fill-opacity", "fill-rule", "x1", "y1", "x2", "y2",
    )

    private fun layers(): List<Triple<String, String, List<SvgElement>>> = pack.items.values.flatMap { item ->
        listOfNotNull(item.backSvg?.let { Triple(item.id, "back", SvgParser.parse(it)) }, item.frontSvg?.let { Triple(item.id, "front", SvgParser.parse(it)) })
    }

    private fun walk(e: SvgElement, f: (SvgElement) -> Unit) { f(e); e.children.forEach { walk(it, f) } }

    @Test fun everyDecorationHasArtAndShopDetails() {
        assertEquals(93, pack.items.size)
        assertEquals(pack.order.toSet(), pack.items.keys)
        for (item in pack.items.values) {
            assertTrue(item.id, item.backSvg != null || item.frontSvg != null)
            assertTrue(item.id, item.kind == "static" || item.kind == "animated")
            assertTrue(item.id, item.price > 0 && item.name.isNotBlank())
        }
    }

    @Test fun packListsExactlyTheWebsiteCatalogue() {
        val ids = Regex("""\{\s*id:\s*"([a-z0-9-]+)"""").findAll(WebSources.read("src/components/decorations/catalog.ts") + WebSources.read("src/components/decorations/catalog-extra.ts"))
            .map { it.groupValues[1] }.toSet()
        assertEquals("regenerate decorations.json with tools/gen-decorations.mjs", ids, pack.items.keys)
    }

    @Test fun packAnimationsMatchTheWebsiteStylesheet() {
        val css = WebSources.read("src/styles/decorations.css")
        val names = Regex("""@keyframes\s+([\w-]+)""").findAll(css).map { it.groupValues[1] }.toSet()
        assertEquals("regenerate decorations.json with tools/gen-decorations.mjs", names, pack.anim.keyframes.keys)
    }

    @Test fun artworkUsesOnlyWhatTheRendererSupports() {
        for ((id, layer, roots) in layers()) for (root in roots) walk(root) { e ->
            assertTrue("$id/$layer: tag ${e.tag}", e.tag in allowedTags)
            for (a in e.attrs.keys) assertTrue("$id/$layer: attribute $a on ${e.tag}", a in allowedAttrs)
            e.attrs["transform"]?.let { t ->
                val rest = Regex("""(translate|rotate|scale)\([^)]*\)""").replace(t, "").trim()
                assertEquals("$id/$layer: transform '$t'", "", rest)
            }
            for (k in listOf("fill", "stroke", "stop-color")) e.attrs[k]?.let { v ->
                assertNotNull("$id/$layer: $k=$v", SvgValues.paint(v, 0xFFB8A2FF))
            }
        }
    }

    @Test fun everyUrlReferenceResolvesInsideItsLayer() {
        for ((id, layer, roots) in layers()) {
            val ids = HashSet<String>()
            val refs = ArrayList<String>()
            for (root in roots) walk(root) { e ->
                e.id?.let { ids += it }
                for (k in listOf("fill", "stroke", "filter", "clip-path")) e.attrs[k]?.takeIf { it.startsWith("url(") }?.let { refs += it.substringAfter("#").substringBefore(")") }
            }
            for (r in refs) assertTrue("$id/$layer: dangling url(#$r)", r in ids)
        }
    }

    @Test fun everyAnimationClassIsKnown() {
        for ((id, layer, roots) in layers()) for (root in roots) walk(root) { e ->
            val d = e.classes.filter { it.startsWith("d-") && it != "d-rev" && it != "d-soft" }
            if (d.isNotEmpty()) assertNotNull("$id/$layer: ${e.classes}", pack.anim.resolve(e.classes))
        }
    }

    /**
     * In a browser a CSS `transform` animation replaces the element's own `transform` attribute, so an element that has
     * both jumps to the corner. The native renderer composes them instead (what the artwork means). Only one decoration
     * does this today, and this test keeps it from spreading unnoticed.
     */
    @Test fun elementsThatAnimateTransformAndAlsoHaveOneAreKnown() {
        val offenders = sortedSetOf<String>()
        for ((id, _, roots) in layers()) for (root in roots) walk(root) { e ->
            val a = pack.anim.resolve(e.classes)
            if (a != null && a.hasTransform && "transform" in e.attrs) offenders += id
        }
        assertEquals(setOf("pulse-aura"), offenders)
    }

    @Test fun animatedDecorationsAnimateAndStaticOnesDoNot() {
        for (item in pack.items.values) {
            val anyAnim = listOfNotNull(item.backSvg, item.frontSvg).flatMap { SvgParser.parse(it) }.let { roots ->
                var found = false
                for (r in roots) walk(r) { if (pack.anim.resolve(it.classes) != null) found = true }
                found
            }
            assertEquals("${item.id} (${item.kind})", item.animated, anyAnim)
        }
    }
}

class DecoAnimTest {
    private fun anim(vararg classes: String) = checkNotNull(pack.anim.resolve(classes.toList())) { classes.toList().toString() }

    @Test fun spinTurnsClockwiseOnceEverySixSeconds() {
        val a = anim("d-spin")
        assertEquals(90.0, a.at(1.5, 6.0, 0.0, 1.0)!!.rotDeg, 1e-6)
        assertEquals(180.0, a.at(3.0, 6.0, 0.0, 1.0)!!.rotDeg, 1e-6)
        assertEquals(90.0, a.at(7.5, 6.0, 0.0, 1.0)!!.rotDeg, 1e-6)  // loops
        assertEquals(50.0, a.ox, 0.0)
    }

    @Test fun reverseSpinGoesTheOtherWay() {
        assertEquals(270.0, anim("d-spin", "d-rev").at(1.5, 6.0, 0.0, 1.0)!!.rotDeg, 1e-6)
    }

    @Test fun counterSpinKeepsShapesUpright() {
        assertEquals(-90.0, anim("d-unspin").at(1.5, 6.0, 0.0, 1.0)!!.rotDeg, 1e-6)
    }

    @Test fun twinkleScalesAndRotatesThenReturns() {
        val a = anim("d-twinkle")
        val start = a.at(0.0, 2.0, 0.0, 1.0)!!
        assertEquals(0.4, start.sx, 1e-9); assertEquals(0.4, start.opacity!!, 1e-9)
        val peak = a.at(1.0, 2.0, 0.0, 1.0)!!
        assertEquals(1.0, peak.sx, 1e-9); assertEquals(45.0, peak.rotDeg, 1e-9); assertEquals(1.0, peak.opacity!!, 1e-9)
        val quarter = a.at(0.5, 2.0, 0.0, 1.0)!!   // ease-in-out is symmetric, so halfway between the keyframes
        assertEquals(0.7, quarter.sx, 1e-3); assertEquals(22.5, quarter.rotDeg, 1e-2)
    }

    @Test fun blinkSwitchesInHardSteps() {
        val a = anim("d-blink")
        assertEquals(1.0, a.at(0.43, 1.0, 0.0, 1.0)!!.opacity!!, 0.0)
        assertEquals(1.0, a.at(0.439, 1.0, 0.0, 1.0)!!.opacity!!, 0.0)   // still on until the step at 44%
        assertEquals(0.0, a.at(0.50, 1.0, 0.0, 1.0)!!.opacity!!, 0.0)
        assertEquals(0.0, a.at(0.59, 1.0, 0.0, 1.0)!!.opacity!!, 0.0)
        assertEquals(1.0, a.at(0.70, 1.0, 0.0, 1.0)!!.opacity!!, 0.0)
    }

    @Test fun positiveDelayKeepsTheRestingPose() {
        assertNull(anim("d-spin").at(0.5, 6.0, 1.0, 1.0))
        assertNotNull(anim("d-spin").at(1.0, 6.0, 1.0, 1.0))
    }

    @Test fun softBreatheStaysBrighter() {
        val hard = anim("d-breathe").at(0.0, 4.0, 0.0, 1.0)!!.opacity!!
        val soft = anim("d-breathe", "d-soft").at(0.0, 4.0, 0.0, 1.0)!!.opacity!!
        assertEquals(0.35, hard, 1e-9); assertEquals(0.7, soft, 1e-9)
    }

    @Test fun equalizerBarsGrowFromTheirBase() {
        val a = anim("d-eq")
        assertEquals(1.0, a.oy, 0.0)
        assertEquals(0.3, a.at(0.0, 1.0, 0.0, 1.0)!!.sy, 1e-9)
        assertEquals(1.0, a.at(0.25, 1.0, 0.0, 1.0)!!.sy, 1e-9)
    }

    @Test fun fallMovesDownAndFades() {
        val a = anim("d-fall")
        val mid = a.at(0.5, 1.0, 0.0, 1.0)!!
        assertTrue(mid.ty > -2.0 && mid.ty < 34.0)
        assertEquals(0.0, a.at(0.0, 1.0, 0.0, 1.0)!!.opacity!!, 1e-9)
        assertEquals(1.0, a.at(0.2, 1.0, 0.0, 1.0)!!.opacity!!, 1e-9)
    }

    @Test fun saturnMoonIsInFrontForHalfTheOrbitAndBehindForTheOther() {
        val front = anim("d-moon-front"); val back = anim("d-moon-back")
        assertEquals(1.0, front.at(0.25 * 8, 8.0, 0.0, 0.0)!!.opacity!!, 1e-9)
        assertEquals(0.0, front.at(0.75 * 8, 8.0, 0.0, 0.0)!!.opacity!!, 1e-9)
        assertEquals(0.0, back.at(0.25 * 8, 8.0, 0.0, 0.0)!!.opacity!!, 1e-9)
        assertEquals(1.0, back.at(0.75 * 8, 8.0, 0.0, 0.0)!!.opacity!!, 1e-9)
        val quarter = front.at(0.25 * 8, 8.0, 0.0, 0.0)!!
        assertEquals(0.0, quarter.tx, 1e-6); assertEquals(12.5, quarter.ty, 1e-6); assertEquals(1.18, quarter.sx, 1e-6)
    }

    @Test fun missingDurationMeansNoAnimation() {
        assertNull(anim("d-spin").at(1.0, 0.0, 0.0, 1.0))
    }
}
