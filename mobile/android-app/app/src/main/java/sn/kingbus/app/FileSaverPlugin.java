package sn.kingbus.app;

import android.Manifest;
import android.content.ActivityNotFoundException;
import android.content.ContentResolver;
import android.content.ContentValues;
import android.content.Intent;
import android.media.MediaScannerConnection;
import android.net.Uri;
import android.os.Build;
import android.os.Environment;
import android.provider.MediaStore;
import android.util.Base64;
import androidx.annotation.RequiresApi;
import androidx.core.content.FileProvider;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.OutputStream;

/**
 * Enregistre un fichier préparé par le site (liste PDF, billet, CSV) dans le dossier
 * « Téléchargements » du téléphone, puis permet de l'ouvrir.
 * La vue web d'Android ignore les téléchargements lancés par une page : sans ce module,
 * rien n'est enregistré. Côté site : src/lib/save-file.ts.
 */
@CapacitorPlugin(
    name = "FileSaver",
    permissions = @Permission(alias = "storage", strings = { Manifest.permission.WRITE_EXTERNAL_STORAGE })
)
public class FileSaverPlugin extends Plugin {

    @PluginMethod
    public void save(PluginCall call) {
        // Avant Android 10, écrire dans Téléchargements demande l'accord de l'utilisateur.
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q && getPermissionState("storage") != PermissionState.GRANTED) {
            requestPermissionForAlias("storage", call, "onStoragePermission");
            return;
        }
        write(call);
    }

    @PermissionCallback
    private void onStoragePermission(PluginCall call) {
        if (getPermissionState("storage") == PermissionState.GRANTED) write(call);
        else call.reject("Autorisation de stockage refusée", "PERMISSION_DENIED");
    }

    private void write(PluginCall call) {
        String data = call.getString("data");
        String filename = call.getString("filename");
        String mimeType = call.getString("mimeType", "application/octet-stream");
        if (data == null || filename == null) {
            call.reject("Fichier incomplet");
            return;
        }
        filename = filename.replaceAll("[\\\\/:*?\"<>|\\p{Cntrl}]", "_");

        try {
            byte[] bytes = Base64.decode(data, Base64.DEFAULT);
            Uri uri = Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q
                ? writeToMediaStore(bytes, filename, mimeType)
                : writeToPublicFolder(bytes, filename, mimeType);
            JSObject result = new JSObject();
            result.put("uri", uri.toString());
            call.resolve(result);
        } catch (Exception e) {
            call.reject("Enregistrement impossible", "WRITE_FAILED", e);
        }
    }

    @RequiresApi(Build.VERSION_CODES.Q)
    private Uri writeToMediaStore(byte[] bytes, String filename, String mimeType) throws IOException {
        ContentResolver resolver = getContext().getContentResolver();
        ContentValues values = new ContentValues();
        values.put(MediaStore.MediaColumns.DISPLAY_NAME, filename);
        values.put(MediaStore.MediaColumns.MIME_TYPE, mimeType);
        values.put(MediaStore.MediaColumns.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS);
        values.put(MediaStore.MediaColumns.IS_PENDING, 1);
        Uri uri = resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values);
        if (uri == null) throw new IOException("Dossier Téléchargements inaccessible");
        try {
            try (OutputStream out = resolver.openOutputStream(uri)) {
                if (out == null) throw new IOException("Écriture impossible");
                out.write(bytes);
            }
            ContentValues done = new ContentValues();
            done.put(MediaStore.MediaColumns.IS_PENDING, 0);
            resolver.update(uri, done, null, null);
            return uri;
        } catch (IOException | RuntimeException e) {
            resolver.delete(uri, null, null);
            throw e;
        }
    }

    @SuppressWarnings("deprecation")
    private Uri writeToPublicFolder(byte[] bytes, String filename, String mimeType) throws IOException {
        File folder = Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS);
        if (!folder.exists() && !folder.mkdirs()) throw new IOException("Dossier Téléchargements inaccessible");
        int dot = filename.lastIndexOf('.');
        String base = dot > 0 ? filename.substring(0, dot) : filename;
        String extension = dot > 0 ? filename.substring(dot) : "";
        File file = new File(folder, filename);
        for (int i = 1; file.exists(); i++) file = new File(folder, base + " (" + i + ")" + extension);
        try (OutputStream out = new FileOutputStream(file)) {
            out.write(bytes);
        }
        MediaScannerConnection.scanFile(getContext(), new String[] { file.getPath() }, new String[] { mimeType }, null);
        return FileProvider.getUriForFile(getContext(), getContext().getPackageName() + ".fileprovider", file);
    }

    /** Ouvre un fichier enregistré par save() dans l'application du téléphone qui sait le lire. */
    @PluginMethod
    public void open(PluginCall call) {
        String uri = call.getString("uri");
        if (uri == null || !uri.startsWith("content://")) {
            call.reject("Fichier introuvable");
            return;
        }
        Intent intent = new Intent(Intent.ACTION_VIEW);
        intent.setDataAndType(Uri.parse(uri), call.getString("mimeType", "*/*"));
        intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
        try {
            getActivity().startActivity(intent);
            call.resolve();
        } catch (ActivityNotFoundException e) {
            call.reject("Aucune application pour ouvrir ce fichier", "NO_VIEWER", e);
        } catch (RuntimeException e) {
            call.reject("Ouverture impossible", "OPEN_FAILED", e);
        }
    }
}
