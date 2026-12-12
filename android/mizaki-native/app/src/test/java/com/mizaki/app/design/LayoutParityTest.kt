package com.mizaki.app.design

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class LayoutParityTest {
    private val shell = WebSources.read("src/styles/shell.css")

    @Test fun pagePaddingFollowsTheWebBreakpoints() {
        val steps = Regex("""@media \(min-width: (\d+)px\)\s*\{\s*:root\s*\{\s*--page-pad:\s*(\d+)px""").findAll(shell)
            .associate { it.groupValues[1].toInt() to it.groupValues[2].toInt() }
        assertEquals("tokens.css base", CssTokens.px("page-pad"), Layout.pagePad(320))
        for ((min, pad) in steps) {
            assertEquals("at $min", pad, Layout.pagePad(min))
        }
        assertEquals(2, steps.size)
        assertEquals(16, Layout.pagePad(719))
        assertEquals(28, Layout.pagePad(720))
        assertEquals(28, Layout.pagePad(1023))
        assertEquals(36, Layout.pagePad(1024))
    }

    @Test fun contentIsCappedAtTheWebWidth() {
        assertTrue(shell.contains("max-width: ${Layout.MAX_CONTENT_DP}px"))
    }

    @Test fun navigationSizesMatchTheTokens() {
        assertEquals(CssTokens.px("sidebar-w"), Layout.SIDEBAR_DP)
        assertEquals(CssTokens.px("tabbar-h"), Layout.TAB_BAR_HEIGHT_DP)
        assertTrue(shell.contains("min(calc(100% - ${Layout.TAB_BAR_SIDE_MARGIN_DP * 2}px), ${Layout.TAB_BAR_MAX_DP}px)"))
        assertTrue(shell.contains("bottom: calc(${Layout.TAB_BAR_BOTTOM_MARGIN_DP}px + var(--safe-bottom))"))
    }

    @Test fun achievementGridColumnsMatchTheCss() {
        val pages = WebSources.read("src/styles/pages.css")
        assertTrue(pages.contains("@media (min-width: 560px)") || pages.contains("(min-width: 560px)"))
        assertEquals(1, Layout.achievementColumns(375))
        assertEquals(1, Layout.achievementColumns(559))
        assertEquals(2, Layout.achievementColumns(560))
        assertEquals(2, Layout.achievementColumns(1023))
        assertEquals(3, Layout.achievementColumns(1024))
        assertTrue(Regex("""\.achievement-summary\s*\{\s*max-width:\s*${Layout.ACHIEVEMENT_SUMMARY_MAX_DP}px""").containsMatchIn(pages))
        assertTrue(pages.contains("grid-template-columns: minmax(0, 1fr) ${Layout.ACHIEVEMENT_SEGMENT_DP}px"))
    }

    @Test fun profileGoesTwoPaneAt720() {
        assertFalse(Layout.profileTwoPane(719))
        assertTrue(Layout.profileTwoPane(720))
    }

    @Test fun sidebarReplacesTheTabBarOnWideScreens() {
        assertFalse(Layout.useSidebar(411))   // phone
        assertFalse(Layout.useSidebar(600))   // small tablet portrait
        assertTrue(Layout.useSidebar(840))    // expanded window size class
        assertTrue(Layout.useSidebar(1280))
    }

    @Test fun pageBottomPaddingClearsTheTabBar() {
        assertTrue(Layout.pageBottomDp(sidebar = false) >= Layout.TAB_BAR_HEIGHT_DP + Layout.TAB_BAR_BOTTOM_MARGIN_DP + 56)
        assertEquals(72, Layout.pageBottomDp(sidebar = true))
    }

    @Test fun toolbarAndChipsSwitchAtTheWebBreakpoints() {
        assertFalse(Layout.achievementToolbarSplit(559)); assertTrue(Layout.achievementToolbarSplit(560))
        assertFalse(Layout.chipsWrap(1023)); assertTrue(Layout.chipsWrap(1024))
    }
}
