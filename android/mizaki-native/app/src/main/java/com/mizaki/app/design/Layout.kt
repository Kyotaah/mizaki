package com.mizaki.app.design

/** Responsive rules ported from the website's breakpoints, in dp. Pure so they can be tested. */
object Layout {
    const val MAX_CONTENT_DP = 1120

    /** --page-pad: 16 on phones, 28 from 720, 36 from 1024. */
    fun pagePad(widthDp: Int): Int = when {
        widthDp >= 1024 -> 36
        widthDp >= 720 -> 28
        else -> 16
    }

    /** Achievement grid columns: 1, then 2 from 560, then 3 from 1024. */
    fun achievementColumns(widthDp: Int): Int = when {
        widthDp >= 1024 -> 3
        widthDp >= 560 -> 2
        else -> 1
    }

    /** Profile shows card and details side by side from 720 (minmax(300,360) + rest). */
    fun profileTwoPane(widthDp: Int): Boolean = widthDp >= 720

    /** Wide screens get the sidebar instead of the floating tab bar. The web switches at 1024 CSS px; Android tablets and foldables are wider in dp, so 840 is used. */
    fun useSidebar(widthDp: Int): Boolean = widthDp >= 840

    /** Tab bar is at most 520 wide, centred, with 12 of margin each side and 10 above the system bar. */
    const val TAB_BAR_MAX_DP = 520
    const val TAB_BAR_SIDE_MARGIN_DP = 12
    const val TAB_BAR_BOTTOM_MARGIN_DP = 10

    /** --tabbar-h and --sidebar-w. */
    const val TAB_BAR_HEIGHT_DP = 64
    const val SIDEBAR_DP = 272

    /** Page bottom padding: --tabbar-h + safe area + 56 on phones; 72 once the sidebar replaces the tab bar. */
    fun pageBottomDp(sidebar: Boolean): Int = if (sidebar) 72 else TAB_BAR_HEIGHT_DP + TAB_BAR_BOTTOM_MARGIN_DP + 56

    /** The achievement toolbar puts search and the All/Unlocked control side by side from 560. */
    fun achievementToolbarSplit(widthDp: Int): Boolean = widthDp >= 560

    /** From 1024 the category chips wrap instead of scrolling sideways, and the summary card stops at 560. */
    fun chipsWrap(widthDp: Int): Boolean = widthDp >= 1024
    const val ACHIEVEMENT_SUMMARY_MAX_DP = 560
    const val ACHIEVEMENT_SEGMENT_DP = 220
}
