package in.keeprecord.journal;

import android.app.DownloadManager;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.os.Environment;
import android.os.Build;
import android.provider.Settings;

import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.JSObject;

@CapacitorPlugin(name = "RecordAppUpdater")
public class RecordAppUpdaterPlugin extends Plugin {
    @PluginMethod
    public void getInstalledVersion(PluginCall call) {
        try {
            android.content.pm.PackageInfo info = getContext().getPackageManager()
                .getPackageInfo(getContext().getPackageName(), 0);
            long code = Build.VERSION.SDK_INT >= Build.VERSION_CODES.P
                ? info.getLongVersionCode() : info.versionCode;
            JSObject result = new JSObject();
            result.put("versionCode", code);
            result.put("versionName", info.versionName == null ? "Unknown" : info.versionName);
            call.resolve(result);
        } catch (Exception error) {
            call.reject("Could not read the installed RECORD version: " + error.getMessage());
        }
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
            String safeName = fileName.replaceAll("[^A-Za-z0-9._-]", "_");
            DownloadManager.Request request = new DownloadManager.Request(Uri.parse(url));
            request.setTitle("RECORD app update");
            request.setDescription("Downloading the latest RECORD update");
            request.setMimeType("application/vnd.android.package-archive");
            request.setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE);
            request.setDestinationInExternalFilesDir(getContext(), Environment.DIRECTORY_DOWNLOADS, safeName);
            long downloadId = manager.enqueue(request);
            JSObject result = new JSObject();
            result.put("downloadId", String.valueOf(downloadId));
            call.resolve(result);
        } catch (Exception error) {
            call.reject("Could not start APK download: " + error.getMessage());
        }
    }

    @PluginMethod
    public void checkDownloadStatus(PluginCall call) {
        String downloadIdValue = call.getString("downloadId");
        long downloadId;
        try { downloadId = Long.parseLong(downloadIdValue); }
        catch (Exception invalidId) { downloadId = -1L; }
        if (downloadId < 0) {
            call.reject("Invalid RECORD update download ID.");
            return;
        }
        DownloadManager manager = (DownloadManager) getContext().getSystemService(Context.DOWNLOAD_SERVICE);
        if (manager == null) {
            call.reject("Android download service is unavailable.");
            return;
        }
        DownloadManager.Query query = new DownloadManager.Query().setFilterById(downloadId);
        try (android.database.Cursor cursor = manager.query(query)) {
            if (cursor == null || !cursor.moveToFirst()) {
                call.reject("Android could not find the RECORD update download.");
                return;
            }
            int status = cursor.getInt(cursor.getColumnIndexOrThrow(DownloadManager.COLUMN_STATUS));
            JSObject result = new JSObject();
            if (status == DownloadManager.STATUS_PENDING || status == DownloadManager.STATUS_RUNNING || status == DownloadManager.STATUS_PAUSED) {
                long downloaded = cursor.getLong(cursor.getColumnIndexOrThrow(DownloadManager.COLUMN_BYTES_DOWNLOADED_SO_FAR));
                long total = cursor.getLong(cursor.getColumnIndexOrThrow(DownloadManager.COLUMN_TOTAL_SIZE_BYTES));
                result.put("status", "running");
                result.put("progress", total > 0 ? Math.max(0, Math.min(100, (int) (downloaded * 100 / total))) : -1);
                call.resolve(result);
                return;
            }
            if (status == DownloadManager.STATUS_FAILED) {
                int reason = cursor.getInt(cursor.getColumnIndexOrThrow(DownloadManager.COLUMN_REASON));
                result.put("status", "failed");
                result.put("reason", reason);
                call.resolve(result);
                return;
            }
            if (status != DownloadManager.STATUS_SUCCESSFUL) {
                result.put("status", "running");
                result.put("progress", -1);
                call.resolve(result);
                return;
            }
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && !getContext().getPackageManager().canRequestPackageInstalls()) {
                Intent permission = new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                    Uri.parse("package:" + getContext().getPackageName()));
                permission.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                getContext().startActivity(permission);
                result.put("status", "permission_required");
                call.resolve(result);
                return;
            }
            Uri apkUri = manager.getUriForDownloadedFile(downloadId);
            if (apkUri == null) {
                call.reject("The APK downloaded, but Android could not open the file.");
                return;
            }
            Intent install = new Intent(Intent.ACTION_VIEW);
            install.setDataAndType(apkUri, "application/vnd.android.package-archive");
            install.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_GRANT_READ_URI_PERMISSION);
            getContext().startActivity(install);
            result.put("status", "installer_opened");
            call.resolve(result);
        } catch (Exception error) {
            call.reject("Could not check or install the update: " + error.getMessage());
        }
    }
}
