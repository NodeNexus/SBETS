package io.github.nodenexus.sbets

import java.time.LocalDate
import java.time.LocalDateTime
import java.time.YearMonth
import kotlin.math.abs

/** "₹12,34,567" the way India writes it, with paise only when there are some. */
fun rupees(paise: Long): String {
    val whole = (abs(paise) / 100).toString()
    val grouped = if (whole.length <= 3) whole else whole.dropLast(3).reversed().chunked(2).joinToString(",").reversed() + "," + whole.takeLast(3)
    val rest = abs(paise) % 100
    return (if (paise < 0) "−₹" else "₹") + grouped + if (rest == 0L) "" else ".%02d".format(java.util.Locale.ROOT, rest)
}

/** What the page knew when it was open last. Amounts are paise. */
class Month(val day: LocalDate, private val spent: Long, private val spentToday: Long, private val limit: Long, private val reserved: Long) {

    private fun same(today: LocalDate) = YearMonth.from(today) == YearMonth.from(day)

    fun spent(today: LocalDate): Long = if (same(today)) spent else 0

    /** What is safe to spend today, also on a day the app was not opened yet. Null without a monthly limit. */
    fun safe(today: LocalDate): Long? {
        if (limit <= 0) return null
        val already = if (today == day) spentToday else 0
        val daysLeft = today.lengthOfMonth() - today.dayOfMonth + 1
        val open = limit - spent(today) - (if (same(today)) reserved else 0) + already
        return maxOf(0, Math.floorDiv(open, daysLeft * 100L) * 100) - already
    }
}

class Bill(val name: String, val paise: Long, val date: LocalDate)

/** Nine in the morning of the next day with a bill. */
fun nextMorning(bills: List<Bill>, now: LocalDateTime): LocalDateTime? = bills.map { it.date.atTime(9, 0) }.filter { it > now }.minOrNull()
