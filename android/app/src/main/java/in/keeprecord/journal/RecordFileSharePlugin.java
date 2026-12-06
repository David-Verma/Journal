package in.keeprecord.journal;
import android.content.ContentValues;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.provider.MediaStore;
import android.util.Base64;
import androidx.core.content.FileProvider;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.File;
import java.io.FileOutputStream;
import java.io.OutputStream;

@CapacitorPlugin(name = "RecordFileShare")
public class RecordFileSharePlugin extends Plugin {
    private byte[] readBytes(PluginCall call) {
        String encoded = call.getString("base64");
        if (encoded == null || encoded.isEmpty()) throw new IllegalArgumentException("Missing export file data.");
        return Base64.decode(encoded, Base64.DEFAULT);
    }
    private String safeName(PluginCall call) {
        String name = call.getString("fileName");
        if (name == null || name.trim().isEmpty()) throw new IllegalArgumentException("Missing export file name.");
        name = name.replaceAll("[^A-Za-z0-9._-]", "_");
        return name.length() > 120 ? name.substring(name.length() - 120) : name;
    }
    private File writeExport(PluginCall call) throws Exception {
        File directory = new File(getContext().getCacheDir(), "record_exports");
        if (!directory.exists() && !directory.mkdirs()) throw new IllegalStateException("Could not create export folder.");
        File output = new File(directory, safeName(call));
        try (FileOutputStream stream = new FileOutputStream(output)) { stream.write(readBytes(call)); stream.flush(); }
        return output;
    }
    private Uri contentUri(File file) {
        return FileProvider.getUriForFile(getContext(), getContext().getPackageName() + ".fileprovider", file);
    }
    @PluginMethod
    public void openFile(PluginCall call) {
        try {
            String mime = call.getString("mimeType", "application/vnd.ms-excel");
            Uri uri;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                ContentValues values = new ContentValues();
                values.put(MediaStore.MediaColumns.DISPLAY_NAME, safeName(call));
                values.put(MediaStore.MediaColumns.MIME_TYPE, mime);
                values.put(MediaStore.MediaColumns.RELATIVE_PATH, "Download/RECORD");
                values.put(MediaStore.MediaColumns.IS_PENDING, 1);
                Uri saved = getContext().getContentResolver().insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values);
                if (saved == null) throw new IllegalStateException("Android could not create the Downloads file.");
                try (OutputStream stream = getContext().getContentResolver().openOutputStream(saved)) {
                    if (stream == null) throw new IllegalStateException("Could not write the Downloads file.");
                    stream.write(readBytes(call)); stream.flush();
                }
                ContentValues ready = new ContentValues();
                ready.put(MediaStore.MediaColumns.IS_PENDING, 0);
                getContext().getContentResolver().update(saved, ready, null, null);
                uri = saved;
            } else {
                uri = contentUri(writeExport(call));
            }
            Intent view = new Intent(Intent.ACTION_VIEW);
            view.setDataAndType(uri, mime);
            view.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
            getActivity().startActivity(Intent.createChooser(view, "Open spreadsheet with"));
            call.resolve();
        } catch (Exception error) { call.reject("Could not save and open spreadsheet: " + error.getMessage(), error); }
    }
    @PluginMethod
    public void shareFile(PluginCall call) {
        try {
            File file = writeExport(call);
            String mime = call.getString("mimeType", "text/html");
            Intent send = new Intent(Intent.ACTION_SEND);
            send.setType(mime);
            send.putExtra(Intent.EXTRA_STREAM, contentUri(file));
            send.putExtra(Intent.EXTRA_TEXT, call.getString("text", "Password-protected RECORD export. Ask the sender for the password."));
            send.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
            getActivity().startActivity(Intent.createChooser(send, call.getString("title", "Share RECORD export")));
            call.resolve();
        } catch (Exception error) { call.reject("Could not open Android sharing: " + error.getMessage(), error); }
    }
}
