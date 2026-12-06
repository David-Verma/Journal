package in.keeprecord.journal;

import android.app.DownloadManager;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.database.Cursor;
import android.net.Uri;
import android.os.Environment;
import android.os.Build;
import android.provider.Settings;

import androidx.core.content.ContextCompat;
import androidx.core.content.FileProvider;

import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.JSObject;

@CapacitorPlugin(name = "RecordAppUpdater")
public class RecordAppUpdaterPlugin extends Plugin {
    private long activeDownloadId = -1L;
    private String activeFileName = "RECORD-update.apk";
    private PluginCall pendingCall;

    private final BroadcastReceiver downloadReceiver = new BroadcastReceiver() {
        @Override public void onReceive(Context context, Intent intent) {
            if (DownloadManager.ACTION_DOWNLOAD_COMPLETE.equals(intent.getAction())) {
                long id = intent.getLongExtra(DownloadManager.EXTRA_DOWNLOAD_ID, -1L);
                if (id == activeDownloadId) finishDownload(id);
            }
        }
    };

    @Override
    public void load() {
        IntentFilter filter = new IntentFilter(DownloadManager.ACTION_DOWNLOAD_COMPLETE);
        ContextCompat.registerReceiver(getContext(), downloadReceiver, filter, ContextCompat.RECEIVER_NOT_EXPORTED);
    }

    @Override
    protected void handleOnDestroy() {
        try { getContext().unregisterReceiver(downloadReceiver); } catch (Exception ignored) {}
        super.handleOnDestroy();
    }

    @PluginMethod
    public void downloadAndInstall(PluginCall call) {
        String url = call.getString("url");
        String fileName = call.getString("fileName", "RECORD-update.apk");
        if (url == null || !url.startsWith("https://github.com/") || !url.endsWith(".apk")) {
            call.reject("The update URL is not a trusted GitHub APK link.");
            return;
        }
        DownloadManager manager = (DownloadManager) getContext().getSystemService(Context.DOWNLOAD_SERVICE);
        if (manager == null) {
            call.reject("Android download service is unavailable.");
            return;
        }
        try {
            activeFileName = fileName.replaceAll("[^A-Za-z0-9._-]", "_");
            pendingCall = call;
            DownloadManager.Request request = new DownloadManager.Request(Uri.parse(url));
            request.setTitle("RECORD app update");
            request.setDescription("Downloading the latest RECORD update");
            request.setMimeType("application/vnd.android.package-archive");
            request.setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE);
            request.setDestinationInExternalFilesDir(getContext(), Environment.DIRECTORY_DOWNLOADS, activeFileName);
            activeDownloadId = manager.enqueue(request);
            // Keep the bridge call pending until the APK has downloaded and the installer is opened.
        } catch (Exception error) {
            pendingCall = null;
            call.reject("Could not start APK download: " + error.getMessage());
        }
    }

    private void finishDownload(long downloadId) {
        DownloadManager manager = (DownloadManager) getContext().getSystemService(Context.DOWNLOAD_SERVICE);
        DownloadManager.Query query = new DownloadManager.Query().setFilterById(downloadId);
        try (Cursor cursor = manager.query(query)) {
            if (cursor == null || !cursor.moveToFirst()) return;
            int status = cursor.getInt(cursor.getColumnIndexOrThrow(DownloadManager.COLUMN_STATUS));
            if (status != DownloadManager.STATUS_SUCCESSFUL) {
                int reason = cursor.getInt(cursor.getColumnIndexOrThrow(DownloadManager.COLUMN_REASON));
                if (pendingCall != null) pendingCall.reject("APK download failed (Android error " + reason + ").");
                pendingCall = null;
                return;
            }
            Uri apkUri = manager.getUriForDownloadedFile(downloadId);
            if (apkUri == null) throw new IllegalStateException("Downloaded APK could not be opened.");
            Intent install = new Intent(Intent.ACTION_VIEW);
            install.setDataAndType(apkUri, "application/vnd.android.package-archive");
            install.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_GRANT_READ_URI_PERMISSION);
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && !getContext().getPackageManager().canRequestPackageInstalls()) {
                Intent permission = new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                    Uri.parse("package:" + getContext().getPackageName()));
                permission.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                getContext().startActivity(permission);
                if (pendingCall != null) pendingCall.reject("Allow RECORD to install updates, return to RECORD, then tap Download & Install again.");
            } else {
                getContext().startActivity(install);
                if (pendingCall != null) {
                    JSObject result = new JSObject();
                    result.put("installerOpened", true);
                    pendingCall.resolve(result);
                }
            }
            pendingCall = null;
        } catch (Exception error) {
            if (pendingCall != null) pendingCall.reject("Could not open Android installer: " + error.getMessage());
            pendingCall = null;
        }
    }
}
