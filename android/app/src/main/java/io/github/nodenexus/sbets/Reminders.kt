package io.github.nodenexus.sbets

import android.app.AlarmManager
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import java.time.LocalDate
import java.time.LocalDateTime
import java.time.ZoneId
import org.json.JSONObject

/** A notification on the morning a bill is due. Also runs after a restart of the phone, which forgets all alarms. */
class Reminders : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        if (intent.action == REMIND) tell(context)
        plan(context)
        BookWidget.redraw(context)
    }

    companion object {
        private const val REMIND = "io.github.nodenexus.sbets.REMIND"
        private const val BILLS = "bills"

        private fun bills(context: Context) = JSONObject(Store(context).published).bills()

        /** Sets one alarm for the next morning with a bill, or takes it away. */
        fun plan(context: Context) {
            val alarms = context.getSystemService(AlarmManager::class.java)
            val wake = PendingIntent.getBroadcast(context, 0, Intent(context, Reminders::class.java).setAction(REMIND), PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
            val next = if (Store(context).remind) nextMorning(bills(context), LocalDateTime.now()) else null
            if (next == null) alarms.cancel(wake) else alarms.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, next.atZone(ZoneId.systemDefault()).toInstant().toEpochMilli(), wake)
        }

        private fun tell(context: Context) {
            val store = Store(context)
            val due = bills(context).filter { it.date == LocalDate.now() }
            if (!store.remind || due.isEmpty()) return
            val hide = JSONObject(store.published).optBoolean("hide")
            val title = if (due.size == 1) context.getString(R.string.due_one, due[0].name) else context.getString(R.string.due_many, due.size)
            val text = when {
                hide -> context.getString(R.string.due_open)
                due.size == 1 -> rupees(due[0].paise)
                else -> due.joinToString { "${it.name} ${rupees(it.paise)}" }
            }
            val manager = context.getSystemService(NotificationManager::class.java)
            manager.createNotificationChannel(NotificationChannel(BILLS, context.getString(R.string.channel_bills), NotificationManager.IMPORTANCE_DEFAULT))
            manager.notify(1, Notification.Builder(context, BILLS).setSmallIcon(R.drawable.ic_rupee).setColor(context.getColor(R.color.cloth)).setContentTitle(title).setContentText(text)
                .setStyle(Notification.BigTextStyle().bigText(text)).setContentIntent(open(context, null)).setAutoCancel(true).setVisibility(Notification.VISIBILITY_PRIVATE).build())
        }
    }
}
