package io.github.nodenexus.sbets

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.os.Bundle
import android.view.View
import android.widget.RemoteViews
import java.time.LocalDate
import java.time.format.TextStyle
import java.util.Locale
import org.json.JSONObject

/** A piece of the cover on the home screen: what is safe to spend today, and the ways in. */
class BookWidget : AppWidgetProvider() {
    override fun onUpdate(context: Context, manager: AppWidgetManager, ids: IntArray) = ids.forEach { manager.updateAppWidget(it, draw(context, manager.getAppWidgetOptions(it))) }
    override fun onAppWidgetOptionsChanged(context: Context, manager: AppWidgetManager, id: Int, options: Bundle) = manager.updateAppWidget(id, draw(context, options))

    companion object {
        fun redraw(context: Context) {
            val manager = AppWidgetManager.getInstance(context) ?: return
            manager.getAppWidgetIds(ComponentName(context, BookWidget::class.java)).forEach { manager.updateAppWidget(it, draw(context, manager.getAppWidgetOptions(it))) }
        }

        private fun draw(context: Context, options: Bundle): RemoteViews {
            val views = RemoteViews(context.packageName, R.layout.widget)
            val wide = options.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH, 300)
            val today = LocalDate.now()
            val known = JSONObject(Store(context).published)
            val month = known.month() ?: Month(today, 0, 0, 0, 0)
            val hide = known.optBoolean("hide")
            val show = { paise: Long -> if (hide) "₹•••" else rupees(paise) }
            val name = today.month.getDisplayName(TextStyle.FULL, Locale.ENGLISH)
            val safe = month.safe(today)

            views.setTextViewText(R.id.widget_label, if (safe == null) context.getString(R.string.widget_spent, name) else context.getString(if (safe < 0) R.string.widget_over else R.string.widget_safe))
            views.setTextViewText(R.id.widget_amount, show(if (safe == null) month.spent(today) else kotlin.math.abs(safe)))
            views.setTextViewText(R.id.widget_more, if (safe == null) context.getString(R.string.widget_no_limit) else context.getString(R.string.widget_month, show(month.spent(today)), name))
            views.setViewVisibility(R.id.widget_more, if (wide >= 170) View.VISIBLE else View.GONE)
            views.setViewVisibility(R.id.widget_add, if (wide >= 240) View.VISIBLE else View.GONE)

            views.setOnClickPendingIntent(android.R.id.background, open(context, null))
            views.setOnClickPendingIntent(R.id.widget_scan, open(context, MainActivity.SCAN))
            views.setOnClickPendingIntent(R.id.widget_add, open(context, MainActivity.ADD))
            return views
        }
    }
}

/** Opens the app, with something to do. */
fun open(context: Context, wish: String?): PendingIntent = PendingIntent.getActivity(
    context, 0, Intent(context, MainActivity::class.java).setAction(wish ?: Intent.ACTION_MAIN), PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT,
)

fun JSONObject.month(): Month? = runCatching { Month(LocalDate.parse(getString("day")), optLong("spent"), optLong("spentToday"), optLong("limit"), optLong("reserved")) }.getOrNull()

fun JSONObject.bills(): List<Bill> {
    val list = optJSONArray("bills") ?: return emptyList()
    return (0 until list.length()).mapNotNull { at -> runCatching { list.getJSONObject(at).run { Bill(getString("name"), getLong("paise"), LocalDate.parse(getString("date"))) } }.getOrNull() }
}
