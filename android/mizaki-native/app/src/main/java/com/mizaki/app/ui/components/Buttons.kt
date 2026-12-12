package com.mizaki.app.ui.components

import androidx.compose.foundation.background
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.defaultMinSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import com.mizaki.app.ui.theme.Miz
import com.mizaki.app.ui.theme.MizType
import com.mizaki.app.ui.theme.mizClickable
import com.mizaki.app.ui.theme.pressScale

enum class ButtonStyle { Primary, Tinted, Gray, Plain, Danger }
enum class ButtonSize(val min: Dp, val padding: Dp) { Md(48.dp, 22.dp), Lg(52.dp, 22.dp), Sm(36.dp, 16.dp) }

/** The website's .btn: a pill, 600 weight, springs down when pressed. */
@Composable
fun MizButton(
    text: String,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    style: ButtonStyle = ButtonStyle.Primary,
    size: ButtonSize = ButtonSize.Md,
    enabled: Boolean = true,
    busy: Boolean = false,
    block: Boolean = false,
) {
    val c = Miz.colors
    val (bg, fg) = when (style) {
        ButtonStyle.Primary -> c.accent to c.onAccent
        ButtonStyle.Tinted -> c.tintSoft to c.tintText
        ButtonStyle.Gray -> c.fill to c.label
        ButtonStyle.Plain -> Color.Transparent to c.tintText
        ButtonStyle.Danger -> c.red.copy(alpha = 0.16f) to c.red
    }
    val textStyle: TextStyle = when (size) {
        ButtonSize.Lg -> MizType.buttonLg
        ButtonSize.Sm -> MizType.buttonSm
        else -> MizType.button
    }
    val source = remember { MutableInteractionSource() }
    val active = enabled && !busy
    Box(
        modifier
            .then(if (block) Modifier.fillMaxWidth() else Modifier)
            .alpha(if (enabled) 1f else 0.4f)
            .pressScale(source)
            .defaultMinSize(minHeight = size.min)
            .clip(CircleShape)
            .background(bg)
            .mizClickable(source, enabled = active, role = Role.Button, onClick = onClick)
            .padding(horizontal = if (style == ButtonStyle.Plain) 12.dp else size.padding),
        contentAlignment = Alignment.Center,
    ) {
        if (busy) CircularProgressIndicator(Modifier.size(20.dp), color = fg, strokeWidth = 2.dp)
        else Text(text, style = textStyle, color = fg, maxLines = 1)
    }
}

/** The website's .icon-button: a 40dp round fill with a centred icon. */
@Composable
fun MizIconButton(
    icon: IconKind, description: String, onClick: () -> Unit,
    modifier: Modifier = Modifier, flat: Boolean = false,
) {
    val c = Miz.colors
    val source = remember { MutableInteractionSource() }
    Box(
        modifier
            .pressScale(source, 0.9f)
            .size(48.dp) // touch target; the visible disc is 40dp
            .mizClickable(source, role = Role.Button, onClick = onClick)
            .semantics { contentDescription = description },
        contentAlignment = Alignment.Center,
    ) {
        Box(
            Modifier.size(40.dp).clip(CircleShape).background(if (flat) Color.Transparent else c.fill),
            contentAlignment = Alignment.Center,
        ) { MizIcon(icon, c.label, size = 20.dp) }
    }
}

@Composable
fun ButtonRow(modifier: Modifier = Modifier, content: @Composable () -> Unit) {
    Row(modifier.fillMaxWidth().padding(vertical = 2.dp), horizontalArrangement = Arrangement.spacedBy(10.dp)) { content() }
}

internal val PillShape = RoundedCornerShape(percent = 50)
