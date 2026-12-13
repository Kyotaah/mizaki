@file:OptIn(androidx.compose.ui.text.ExperimentalTextApi::class)

package com.mizaki.app.ui.theme

import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.Font
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontVariation
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.em
import androidx.compose.ui.unit.sp
import com.mizaki.app.R

/**
 * Inter Variable (the same font file the website self-hosts), with weight and optical size
 * set per style. The web's type scale: src/styles/tokens.css (.t-large ... .t-cap).
 */
object MizType {
    private fun style(size: Float, line: Float, weight: Int, tracking: Float): TextStyle {
        val family = FontFamily(
            Font(
                R.font.inter_variable,
                weight = FontWeight(weight),
                variationSettings = FontVariation.Settings(
                    FontVariation.weight(weight),
                    FontVariation.opticalSizing(size.sp),
                ),
            )
        )
        return TextStyle(
            fontFamily = family, fontSize = size.sp, lineHeight = (size * line).sp,
            fontWeight = FontWeight(weight), letterSpacing = tracking.em,
        )
    }

    val large = style(34f, 1.21f, 700, -0.024f)
    val title1 = style(28f, 1.2f, 700, -0.02f)
    val title2 = style(22f, 1.25f, 650, -0.016f)
    val title3 = style(20f, 1.25f, 600, -0.012f)
    val headline = style(17f, 1.3f, 600, -0.01f)
    val body = style(16f, 1.4f, 400, 0f)
    val sub = style(15f, 1.35f, 400, 0f)
    val foot = style(13f, 1.38f, 400, 0f)
    val cap = style(12f, 1.33f, 400, 0f)

    // Component text from components.css.
    val button = style(16f, 1.2f, 600, -0.011f)
    val buttonLg = style(17f, 1.2f, 600, -0.011f)
    val buttonSm = style(14f, 1.2f, 600, -0.011f)
    val rowTitle = style(16f, 1.3f, 500, -0.011f)
    val rowSub = style(13.5f, 1.35f, 400, 0f)
    val groupTitle = style(13f, 1.3f, 600, -0.003f)
    val chip = style(13f, 1.2f, 600, 0f)
    val chipLg = style(14f, 1.2f, 600, 0f)
    val brand = style(19f, 1.0f, 800, -0.04f)
}
