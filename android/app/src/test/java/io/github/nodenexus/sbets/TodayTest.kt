package io.github.nodenexus.sbets

import java.time.LocalDate
import java.time.LocalDateTime
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class TodayTest {
    private fun day(text: String) = LocalDate.parse(text)

    @Test fun amountsLookLikeInIndia() {
        assertEquals("₹0", rupees(0))
        assertEquals("₹999", rupees(99_900))
        assertEquals("₹1,000", rupees(1_00_000))
        assertEquals("₹12,34,567", rupees(12_34_567_00))
        assertEquals("₹1,23,45,678.05", rupees(1_23_45_678_05))
        assertEquals("−₹45.50", rupees(-4550))
    }

    /** The same numbers as on the cover: 18,000 limit, 12,128 spent, 640 for bills, 225 of it today, 13 days left. */
    @Test fun safeToSpendIsTheSameAsOnThePage() {
        val month = Month(day("2027-01-19"), 12_128_00, 225_00, 18_000_00, 640_00)
        assertEquals(194_00L, month.safe(day("2027-01-19")))
        assertEquals(12_128_00L, month.spent(day("2027-01-19")))
    }

    @Test fun theNextDayIsWorkedOutAgain() {
        val month = Month(day("2027-01-19"), 12_128_00, 225_00, 18_000_00, 640_00)
        assertEquals(436_00L, month.safe(day("2027-01-20"))) // 5,232 for 12 days
    }

    @Test fun aNewMonthStartsWithTheWholeLimit() {
        val month = Month(day("2027-01-31"), 17_000_00, 0, 18_000_00, 640_00)
        assertEquals(0L, month.spent(day("2027-02-01")))
        assertEquals(642_00L, month.safe(day("2027-02-01"))) // 18,000 for 28 days
    }

    @Test fun overTheLimitMeansNothingIsSafe() {
        val month = Month(day("2027-01-10"), 20_000_00, 300_00, 18_000_00, 0)
        assertEquals(-300_00L, month.safe(day("2027-01-10")))
        assertNull(Month(day("2027-01-10"), 20_000_00, 0, 0, 0).safe(day("2027-01-10")))
    }

    @Test fun theReminderComesAtNine() {
        val bills = listOf(Bill("Rent", 5_500_00, day("2027-02-03")), Bill("Wifi", 707_00, day("2027-01-20")), Bill("Old", 1, day("2026-12-01")))
        assertEquals(LocalDateTime.parse("2027-01-20T09:00"), nextMorning(bills, LocalDateTime.parse("2027-01-19T22:00")))
        assertEquals(LocalDateTime.parse("2027-02-03T09:00"), nextMorning(bills, LocalDateTime.parse("2027-01-20T09:00")))
        assertNull(nextMorning(bills, LocalDateTime.parse("2027-02-03T10:00")))
    }
}
