package in.keeprecord.journal;
import android.content.Intent;
import android.net.Uri;
import android.util.Base64;
import androidx.core.content.FileProvider;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.File;
import java.io.FileOutputStream;

@CapacitorPlugin(name = "RecordFileShare")
public class RecordFileSharePlugin extends Plugin {
    private File writeExport(PluginCall call) throws Exception {
        String name = call.getString("fileName");
        String encoded = call.getString("base64");
        if (name == null || name.trim().isEmpty() || encoded == null || encoded.isEmpty()) throw new IllegalArgumentException("Missing export file data.");
        name = name.replaceAll("[^A-Za-z0-9._-]", "_");
        if (name.length() > 120) name = name.substring(name.length() - 120);
        byte[] bytes = Base64.decode(encoded, Base64.DEFAULT);
        File directory = new File(getContext().getCacheDir(), "record_exports");
        if (!directory.exists() && !directory.mkdirs()) throw new IllegalStateException("Could not create export folder.");
        File output = new File(directory, name);
        try (FileOutputStream stream = new FileOutputStream(output)) { stream.write(bytes); stream.flush(); }
        return output;
    }
    private Uri contentUri(File file) {
        return FileProvider.getUriForFile(getContext(), getContext().getPackageName() + ".fileprovider", file);
    }
    @PluginMethod
    public void openFile(PluginCall call) {
        try {
            File file = writeExport(call);
            String mime = call.getString("mimeType", "application/vnd.ms-excel");
            Intent view = new Intent(Intent.ACTION_VIEW);
            view.setDataAndType(contentUri(file), mime);
            view.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
            getActivity().startActivity(Intent.createChooser(view, "Open spreadsheet with"));
            call.resolve();
        } catch (Exception error) { call.reject("Could not open exported spreadsheet: " + error.getMessage(), error); }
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
