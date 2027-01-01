package io.github.nodenexus.sbets

import android.content.Intent
import android.os.Build
import android.service.quicksettings.Tile
import android.service.quicksettings.TileService

/** "Scan" next to the torch and the Wi-Fi, one pull from anywhere. */
class ScanTile : TileService() {
    override fun onStartListening() { qsTile?.apply { state = Tile.STATE_INACTIVE; updateTile() } }

    override fun onClick() { if (isLocked) unlockAndRun(::scan) else scan() }

    private fun scan() {
        if (Build.VERSION.SDK_INT >= 34) startActivityAndCollapse(open(this, MainActivity.SCAN))
        else @Suppress("DEPRECATION", "StartActivityAndCollapseDeprecated") startActivityAndCollapse(Intent(this, MainActivity::class.java).setAction(MainActivity.SCAN).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
    }
}
