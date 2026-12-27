package app.slovo.exactalarm

import android.app.AlarmManager
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.provider.Settings
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

/**
 * Android 12+'s exact-alarm permission (`SCHEDULE_EXACT_ALARM`): whether the
 * reader gives it, always true before Android 12, which asks for none, and the
 * system page «Alarms & reminders» for the app, where the reader gives or
 * takes it away. With it, expo-notifications schedules exact alarms (#2888).
 */
class ExactAlarmModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("SlovoExactAlarm")

    Function("allowed") {
      if (Build.VERSION.SDK_INT < Build.VERSION_CODES.S) {
        true
      } else {
        val context = appContext.reactContext ?: throw Exceptions.ReactContextLost()
        val alarms = context.getSystemService(Context.ALARM_SERVICE) as AlarmManager
        alarms.canScheduleExactAlarms()
      }
    }

    AsyncFunction("openSettings") {
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
        val activity = appContext.currentActivity ?: throw Exceptions.MissingActivity()
        val page = Intent(
          Settings.ACTION_REQUEST_SCHEDULE_EXACT_ALARM,
          Uri.parse("package:${activity.packageName}"),
        )
        activity.startActivity(page)
      }
    }
  }
}
