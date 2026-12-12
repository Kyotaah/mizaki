package com.mizaki.app.ui

import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.widthIn
import androidx.compose.runtime.Composable
import androidx.compose.runtime.compositionLocalOf
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import com.mizaki.app.design.Layout

/** Space the floating tab bar takes at the bottom of scrolling pages (--tabbar-h + safe area + 56). */
val LocalBottomInset = compositionLocalOf { 0.dp }

@Composable
fun widthDp(): Int = LocalConfiguration.current.screenWidthDp

/** Centres page content at most 1120dp wide with the website's side padding. */
@Composable
fun PageBox(modifier: Modifier = Modifier, content: @Composable (padding: Dp, widthDp: Int) -> Unit) {
    val w = widthDp()
    val pad = Layout.pagePad(w).dp
    Box(modifier.fillMaxSize(), contentAlignment = Alignment.TopCenter) {
        Box(Modifier.widthIn(max = Layout.MAX_CONTENT_DP.dp).fillMaxWidth().padding(horizontal = pad)) {
            content(pad, w)
        }
    }
}
