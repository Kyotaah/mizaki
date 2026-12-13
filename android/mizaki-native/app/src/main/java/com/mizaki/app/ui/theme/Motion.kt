package com.mizaki.app.ui.theme

import androidx.compose.animation.core.CubicBezierEasing
import androidx.compose.animation.core.FiniteAnimationSpec
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.snap
import androidx.compose.animation.core.spring
import androidx.compose.animation.core.tween
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.InteractionSource
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.collectIsPressedAsState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.semantics.Role
import com.mizaki.app.design.Durations

/** --ease: cubic-bezier(0.32, 0.72, 0, 1) and --ease-out: cubic-bezier(0.22, 1, 0.36, 1). */
val EaseIos = CubicBezierEasing(0.32f, 0.72f, 0f, 1f)
val EaseOutIos = CubicBezierEasing(0.22f, 1f, 0.36f, 1f)

/** Approximations of --spring-gentle and --spring-bouncy (CSS linear() curves). */
object MizMotion {
    fun <T> gentle(reduced: Boolean): FiniteAnimationSpec<T> =
        if (reduced) snap() else spring(dampingRatio = 0.72f, stiffness = 420f)

    fun <T> bouncy(reduced: Boolean): FiniteAnimationSpec<T> =
        if (reduced) snap() else spring(dampingRatio = 0.5f, stiffness = 380f)

    fun <T> fast(reduced: Boolean): FiniteAnimationSpec<T> =
        if (reduced) snap() else tween(Durations.FAST, easing = EaseIos)

    fun <T> base(reduced: Boolean): FiniteAnimationSpec<T> =
        if (reduced) snap() else tween(Durations.BASE, easing = EaseIos)

    fun <T> slow(reduced: Boolean): FiniteAnimationSpec<T> =
        if (reduced) snap() else tween(Durations.SLOW, easing = EaseIos)
}

/** iOS-style press: the element shrinks slightly and springs back. No ripple. */
@Composable
fun Modifier.pressScale(source: InteractionSource, scale: Float = 0.96f): Modifier {
    val pressed by source.collectIsPressedAsState()
    val reduced = LocalReducedMotion.current
    val s by animateFloatAsState(if (pressed) scale else 1f, MizMotion.gentle(reduced), label = "press")
    return this.graphicsLayer { scaleX = s; scaleY = s }
}

/** Click without a ripple; pair with [pressScale] for feedback. */
fun Modifier.mizClickable(
    source: MutableInteractionSource,
    enabled: Boolean = true,
    role: Role? = Role.Button,
    onClick: () -> Unit,
): Modifier = this.clickable(
    interactionSource = source, indication = null, enabled = enabled, role = role, onClick = onClick,
)
