package com.padcast.pro.overlay

import android.annotation.SuppressLint
import android.content.Context
import android.graphics.Color
import android.graphics.PixelFormat
import android.graphics.drawable.GradientDrawable
import android.os.Build
import android.provider.Settings
import android.view.Gravity
import android.view.MotionEvent
import android.view.View
import android.view.WindowManager
import android.widget.Button
import android.widget.LinearLayout

/**
 * Minimal, draggable floating presentation control pill drawn over other apps (Slides, PDF,
 * Browser) using TYPE_APPLICATION_OVERLAY so presenters can Freeze Screen, toggle the Laser
 * Pointer, or Stop Casting without leaving their presentation.
 */
class FloatingControlOverlay(
    private val context: Context,
    private val onToggleFreeze: () -> Unit,
    private val onToggleLaser: () -> Unit,
    private val onLaserMove: (normX: Float, normY: Float, visible: Boolean) -> Unit,
    private val onStopCast: () -> Unit
) {
    private val windowManager = context.getSystemService(Context.WINDOW_SERVICE) as WindowManager
    private var pillContainer: LinearLayout? = null
    private var freezeButton: Button? = null
    private var laserButton: Button? = null
    private var laserTouchLayer: View? = null

    private var isShown = false
    private var isLaserLayerActive = false

    @SuppressLint("ClickableViewAccessibility")
    fun showIfPermitted() {
        if (isShown || !Settings.canDrawOverlays(context)) return

        val overlayType = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY
        } else {
            @Suppress("DEPRECATION")
            WindowManager.LayoutParams.TYPE_PHONE
        }

        val params = WindowManager.LayoutParams(
            WindowManager.LayoutParams.WRAP_CONTENT,
            WindowManager.LayoutParams.WRAP_CONTENT,
            overlayType,
            WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE or WindowManager.LayoutParams.FLAG_LAYOUT_IN_SCREEN,
            PixelFormat.TRANSLUCENT
        ).apply {
            gravity = Gravity.TOP or Gravity.START
            x = 48
            y = 140
        }

        val container = LinearLayout(context).apply {
            orientation = LinearLayout.HORIZONTAL
            setPadding(18, 12, 18, 12)
            background = GradientDrawable().apply {
                setColor(Color.parseColor("#E6111827"))
                cornerRadius = 64f
                setStroke(2, Color.parseColor("#33FFFFFF"))
            }
        }

        val dragHandle = createActionButton("⋮⋮", "#334155") {}
        val freezeBtn = createActionButton("Freeze", "#1E293B") { onToggleFreeze() }
        val laserBtn = createActionButton("Laser", "#1E293B") { onToggleLaser() }
        val stopBtn = createActionButton("Stop", "#DC2626") { onStopCast() }

        freezeButton = freezeBtn
        laserButton = laserBtn

        // Draggable positioning on the handle
        var initialX = 0
        var initialY = 0
        var touchStartX = 0f
        var touchStartY = 0f
        dragHandle.setOnTouchListener { _, event ->
            when (event.action) {
                MotionEvent.ACTION_DOWN -> {
                    initialX = params.x
                    initialY = params.y
                    touchStartX = event.rawX
                    touchStartY = event.rawY
                    true
                }
                MotionEvent.ACTION_MOVE -> {
                    params.x = initialX + (event.rawX - touchStartX).toInt()
                    params.y = initialY + (event.rawY - touchStartY).toInt()
                    windowManager.updateViewLayout(container, params)
                    true
                }
                else -> false
            }
        }

        container.addView(dragHandle)
        container.addView(freezeBtn)
        container.addView(laserBtn)
        container.addView(stopBtn)

        pillContainer = container
        windowManager.addView(container, params)
        isShown = true
    }

    fun updateState(isFrozen: Boolean, isLaserActive: Boolean) {
        freezeButton?.apply {
            text = if (isFrozen) "Resume" else "Freeze"
            background = roundedBg(if (isFrozen) "#D97706" else "#1E293B")
        }
        laserButton?.apply {
            text = if (isLaserActive) "Laser ON" else "Laser"
            background = roundedBg(if (isLaserActive) "#2563EB" else "#1E293B")
        }
        if (isLaserActive && !isLaserLayerActive) {
            attachLaserTouchLayer()
        } else if (!isLaserActive && isLaserLayerActive) {
            detachLaserTouchLayer()
        }
    }

    @SuppressLint("ClickableViewAccessibility")
    private fun attachLaserTouchLayer() {
        if (isLaserLayerActive || !Settings.canDrawOverlays(context)) return
        val overlayType = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY
        } else {
            @Suppress("DEPRECATION")
            WindowManager.LayoutParams.TYPE_PHONE
        }

        val fullParams = WindowManager.LayoutParams(
            WindowManager.LayoutParams.MATCH_PARENT,
            WindowManager.LayoutParams.MATCH_PARENT,
            overlayType,
            WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE,
            PixelFormat.TRANSLUCENT
        )

        val touchView = View(context).apply {
            setBackgroundColor(Color.TRANSPARENT)
            setOnTouchListener { v, event ->
                val normX = (event.x / v.width.coerceAtLeast(1)).coerceIn(0f, 1f)
                val normY = (event.y / v.height.coerceAtLeast(1)).coerceIn(0f, 1f)
                when (event.action) {
                    MotionEvent.ACTION_DOWN, MotionEvent.ACTION_MOVE -> {
                        onLaserMove(normX, normY, true)
                        true
                    }
                    MotionEvent.ACTION_UP, MotionEvent.ACTION_CANCEL -> {
                        onLaserMove(normX, normY, false)
                        true
                    }
                    else -> false
                }
            }
        }
        laserTouchLayer = touchView
        windowManager.addView(touchView, fullParams)
        isLaserLayerActive = true

        // Re-raise control pill above laser touch layer so buttons remain clickable
        pillContainer?.let { pill ->
            val lp = pill.layoutParams
            windowManager.removeView(pill)
            windowManager.addView(pill, lp)
        }
    }

    private fun detachLaserTouchLayer() {
        laserTouchLayer?.let {
            runCatching { windowManager.removeView(it) }
        }
        laserTouchLayer = null
        isLaserLayerActive = false
    }

    fun dismiss() {
        detachLaserTouchLayer()
        pillContainer?.let {
            runCatching { windowManager.removeView(it) }
        }
        pillContainer = null
        isShown = false
    }

    private fun createActionButton(label: String, hexColor: String, onClick: () -> Unit): Button {
        return Button(context).apply {
            text = label
            setTextColor(Color.WHITE)
            textSize = 12f
            isAllCaps = false
            minWidth = 0
            minimumWidth = 0
            setPadding(24, 10, 24, 10)
            background = roundedBg(hexColor)
            layoutParams = LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.WRAP_CONTENT,
                LinearLayout.LayoutParams.WRAP_CONTENT
            ).apply { marginEnd = 10 }
            setOnClickListener { onClick() }
        }
    }

    private fun roundedBg(hexColor: String) = GradientDrawable().apply {
        setColor(Color.parseColor(hexColor))
        cornerRadius = 40f
    }
}
