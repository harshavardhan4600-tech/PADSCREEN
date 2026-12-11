package com.padcast.pro.util

import android.content.Context
import android.net.wifi.WifiManager
import com.padcast.pro.model.NetworkInfoState
import java.net.Inet4Address
import java.net.NetworkInterface

object NetworkUtils {

    fun inspectLocalNetwork(context: Context, port: Int = 8080): NetworkInfoState {
        var hotspotIp: String? = null
        var wifiIp: String? = null

        runCatching {
            val interfaces = NetworkInterface.getNetworkInterfaces()?.toList().orEmpty()
            for (iface in interfaces) {
                if (!iface.isUp || iface.isLoopback) continue
                val name = iface.name.lowercase()
                val ipv4 = iface.inetAddresses.toList()
                    .filterIsInstance<Inet4Address>()
                    .firstOrNull { !it.isLoopbackAddress && it.isSiteLocalAddress }
                    ?.hostAddress ?: continue

                when {
                    name.startsWith("ap") || name.startsWith("swlan") || name.contains("wlan1") || ipv4.startsWith("192.168.43.") -> {
                        hotspotIp = ipv4
                    }
                    name.startsWith("wlan") || name.startsWith("eth") -> {
                        wifiIp = ipv4
                    }
                }
            }
        }

        val activeIp = hotspotIp ?: wifiIp ?: "0.0.0.0"
        val isHotspot = hotspotIp != null
        val ssid = if (isHotspot) {
            "Redmi Pad Pro Hotspot"
        } else {
            val wm = context.applicationContext.getSystemService(Context.WIFI_SERVICE) as? WifiManager
            @Suppress("DEPRECATION")
            val rawSsid = wm?.connectionInfo?.ssid?.removeSurrounding("\"")
            if (rawSsid.isNullOrBlank() || rawSsid == "<unknown ssid>") "Local Wi-Fi LAN" else rawSsid
        }

        return NetworkInfoState(
            ipAddress = activeIp,
            port = port,
            ssid = ssid,
            isHotspotActive = isHotspot,
            isConnected = activeIp != "0.0.0.0"
        )
    }
}
