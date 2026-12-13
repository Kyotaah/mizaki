package com.mizaki.app.ui.components

import androidx.compose.animation.core.animateDpAsState
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.animateColorAsState
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.collectIsPressedAsState
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.selection.toggleable
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.Text
import androidx.compose.material3.minimumInteractiveComponentSize
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.text.input.VisualTransformation
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import com.mizaki.app.design.Radii
import com.mizaki.app.ui.theme.LocalReducedMotion
import com.mizaki.app.ui.theme.Miz
import com.mizaki.app.ui.theme.MizMotion
import com.mizaki.app.ui.theme.MizType
import com.mizaki.app.ui.theme.pressScale

/** The website's .field: a filled rounded box with an accent ring while focused. Label sits above it. */
@Composable
fun MizField(
    value: String,
    onChange: (String) -> Unit,
    modifier: Modifier = Modifier,
    label: String? = null,
    placeholder: String = "",
    hint: String? = null,
    password: Boolean = false,
    enabled: Boolean = true,
    keyboardType: KeyboardType = KeyboardType.Text,
    imeAction: ImeAction = ImeAction.Next,
    onDone: (() -> Unit)? = null,
    leading: (@Composable () -> Unit)? = null,
    trailing: (@Composable () -> Unit)? = null,
    singleLine: Boolean = true,
    minLines: Int = 1,
    maxLines: Int = if (singleLine) 1 else 6,
) {
    val c = Miz.colors
    val reduced = LocalReducedMotion.current
    var focused by remember { mutableStateOf(false) }
    val ring by animateColorAsState(
        if (focused) c.accent.copy(alpha = 0.7f) else Color.Transparent, MizMotion.fast(reduced), label = "ring",
    )
    val shape = RoundedCornerShape(Radii.MD.dp)
    Column(modifier.fillMaxWidth()) {
        if (label != null) Text(label, style = MizType.groupTitle, color = c.muted, modifier = Modifier.padding(start = 4.dp, bottom = 8.dp))
        BasicTextField(
            value = value,
            onValueChange = onChange,
            enabled = enabled,
            singleLine = singleLine,
            minLines = minLines,
            maxLines = maxLines,
            textStyle = MizType.body.copy(color = c.label),
            cursorBrush = SolidColor(c.accent),
            visualTransformation = if (password) PasswordVisualTransformation() else VisualTransformation.None,
            keyboardOptions = KeyboardOptions(keyboardType = if (password) KeyboardType.Password else keyboardType, imeAction = imeAction),
            keyboardActions = KeyboardActions(onDone = { onDone?.invoke() }, onGo = { onDone?.invoke() }),
            modifier = Modifier.fillMaxWidth().onFocusChanged { focused = it.isFocused },
            decorationBox = { inner ->
                Row(
                    Modifier.fillMaxWidth().heightIn(min = 48.dp).clip(shape).background(c.fill)
                        .border(2.5.dp, ring, shape).padding(horizontal = 14.dp, vertical = if (singleLine) 0.dp else 12.dp),
                    verticalAlignment = if (singleLine) Alignment.CenterVertically else Alignment.Top,
                    horizontalArrangement = Arrangement.spacedBy(10.dp),
                ) {
                    leading?.invoke()
                    Box(Modifier.weight(1f), contentAlignment = Alignment.CenterStart) {
                        if (value.isEmpty() && placeholder.isNotEmpty()) Text(placeholder, style = MizType.body, color = c.faint)
                        inner()
                    }
                    trailing?.invoke()
                }
            },
        )
        if (hint != null) Text(hint, style = MizType.foot, color = c.muted, modifier = Modifier.padding(start = 4.dp, top = 8.dp))
    }
}

/** A row inside a [MizGroup] with the label on the left (the sign in form). */
@Composable
fun MizFormRow(
    label: String, value: String, onChange: (String) -> Unit, modifier: Modifier = Modifier,
    divider: Boolean = true, password: Boolean = false, enabled: Boolean = true,
    keyboardType: KeyboardType = KeyboardType.Text, imeAction: ImeAction = ImeAction.Next,
    onDone: (() -> Unit)? = null, placeholder: String = "", trailing: (@Composable () -> Unit)? = null,
) {
    val c = Miz.colors
    var focused by remember { mutableStateOf(false) }
    Row(
        modifier.fillMaxWidth().heightIn(min = 52.dp)
            .background(if (focused) c.fill else Color.Transparent)
            .then(if (divider) Modifier.drawDivider(c.line) else Modifier)
            .padding(horizontal = 16.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        Text(label, style = MizType.rowTitle, color = c.label, modifier = Modifier.width(96.dp))
        BasicTextField(
            value = value, onValueChange = onChange, enabled = enabled, singleLine = true,
            textStyle = MizType.rowTitle.copy(fontWeight = androidx.compose.ui.text.font.FontWeight.Normal, color = c.label),
            cursorBrush = SolidColor(c.accent),
            visualTransformation = if (password) PasswordVisualTransformation() else VisualTransformation.None,
            keyboardOptions = KeyboardOptions(keyboardType = if (password) KeyboardType.Password else keyboardType, imeAction = imeAction),
            keyboardActions = KeyboardActions(onDone = { onDone?.invoke() }, onGo = { onDone?.invoke() }),
            modifier = Modifier.weight(1f).heightIn(min = 52.dp).onFocusChanged { focused = it.isFocused },
            decorationBox = { inner ->
                Box(Modifier.heightIn(min = 52.dp), contentAlignment = Alignment.CenterStart) {
                    if (value.isEmpty() && placeholder.isNotEmpty()) Text(placeholder, style = MizType.rowTitle.copy(fontWeight = androidx.compose.ui.text.font.FontWeight.Normal), color = c.faint)
                    inner()
                }
            },
        )
        trailing?.invoke()
    }
}

private fun Modifier.drawDivider(color: Color): Modifier = this.drawBehind {
    val y = 0.25.dp.toPx()
    drawLine(color, Offset(16.dp.toPx(), y), Offset(size.width, y), strokeWidth = 0.5.dp.toPx())
}

/** The iOS toggle: 51 by 31, green when on, thumb stretches while pressed. */
@Composable
fun MizSwitch(checked: Boolean, onCheckedChange: (Boolean) -> Unit, modifier: Modifier = Modifier, enabled: Boolean = true) {
    val c = Miz.colors
    val reduced = LocalReducedMotion.current
    val source = remember { MutableInteractionSource() }
    val pressed by source.collectIsPressedAsState()
    val track by animateColorAsState(if (checked) c.green else c.fill2, MizMotion.base(reduced), label = "track")
    val thumbWidth by animateDpAsState(if (pressed) 33.dp else 27.dp, MizMotion.fast(reduced), label = "thumbW")
    val x by animateDpAsState(if (checked) (2 + 20 + 0).dp - (if (pressed) 6.dp else 0.dp) else 2.dp, MizMotion.gentle(reduced), label = "thumbX")
    Box(
        modifier
            .minimumInteractiveComponentSize()
            .toggleable(value = checked, enabled = enabled, role = Role.Switch, interactionSource = source, indication = null, onValueChange = onCheckedChange),
        contentAlignment = Alignment.Center,
    ) {
        Box(Modifier.size(width = 51.dp, height = 31.dp).clip(CircleShape).background(track)) {
            Box(
                Modifier.offset(x = x, y = 2.dp).size(width = thumbWidth, height = 27.dp)
                    .shadow(3.dp, CircleShape, ambientColor = Color.Black.copy(alpha = 0.18f), spotColor = Color.Black.copy(alpha = 0.18f))
                    .clip(CircleShape).background(Color.White),
            )
        }
    }
}

/** iOS segmented control: a sliding raised thumb under the selected option. */
@Composable
fun MizSegmented(options: List<String>, selected: Int, onSelect: (Int) -> Unit, modifier: Modifier = Modifier) {
    val c = Miz.colors
    val reduced = LocalReducedMotion.current
    BoxWithConstraints(modifier.fillMaxWidth().clip(RoundedCornerShape(10.dp)).background(c.fill).padding(2.dp)) {
        val itemWidth = maxWidth / options.size
        val x by animateDpAsState(itemWidth * selected, MizMotion.gentle(reduced), label = "segment")
        Box(
            Modifier.offset(x = x).size(width = itemWidth, height = 34.dp)
                .shadow(2.dp, RoundedCornerShape(8.dp), ambientColor = Color.Black.copy(alpha = 0.18f), spotColor = Color.Black.copy(alpha = 0.18f))
                .clip(RoundedCornerShape(8.dp)).background(if (c.isLight) Color.White else c.panel2),
        )
        Row(Modifier.fillMaxWidth()) {
            options.forEachIndexed { i, text ->
                Box(
                    Modifier.weight(1f).heightIn(min = 34.dp)
                        .selectable(selected = i == selected, role = Role.Tab, onClick = { onSelect(i) }),
                    contentAlignment = Alignment.Center,
                ) {
                    Text(
                        text,
                        style = MizType.rowSub.copy(fontSize = androidx.compose.ui.unit.TextUnit(14f, androidx.compose.ui.unit.TextUnitType.Sp),
                            fontWeight = if (i == selected) androidx.compose.ui.text.font.FontWeight.SemiBold else androidx.compose.ui.text.font.FontWeight.Medium),
                        color = if (i == selected) c.label else c.soft,
                    )
                }
            }
        }
    }
}

/** A thin iOS-style slider: accent fill, white thumb. [description] is read by TalkBack together with the value. */
@Composable
fun MizSlider(
    value: Float, onChange: (Float) -> Unit, range: ClosedFloatingPointRange<Float>, description: String,
    modifier: Modifier = Modifier, steps: Int = 0,
) {
    val c = Miz.colors
    androidx.compose.material3.Slider(
        value = value, onValueChange = onChange, valueRange = range, steps = steps,
        modifier = modifier.fillMaxWidth().semantics { contentDescription = description },
        colors = androidx.compose.material3.SliderDefaults.colors(
            thumbColor = Color.White, activeTrackColor = c.accent, inactiveTrackColor = c.fill,
            activeTickColor = Color.Transparent, inactiveTickColor = Color.Transparent,
        ),
    )
}
