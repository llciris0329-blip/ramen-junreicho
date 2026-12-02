package io.github.fullmoonsatoshisudo.ramenjunreicho;

import android.Manifest;
import android.content.ContentResolver;
import android.content.ContentValues;
import android.media.MediaScannerConnection;
import android.net.Uri;
import android.os.Build;
import android.os.Environment;
import android.provider.MediaStore;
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
import java.io.InputStream;
import java.io.OutputStream;
import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.Locale;

/**
 * 撮った写真をスマホのアルバム（Pictures/ラーコレ。1.0.17 までは Pictures/らーめん巡礼帖）にも保存する、このアプリだけの小さなプラグイン。
 * ・Android 10 以上：MediaStore に入れる（権限は要らない）
 * ・Android 9 以下：ストレージの書き込み権限（AndroidManifest で maxSdkVersion=28）を確認してから、Pictures/らーめん巡礼帖 に書く
 * JS からは window.Capacitor の registerPlugin('Album').saveImage({ path, album }) で呼ぶ（src/js/native.js）。
 */
@CapacitorPlugin(
    name = "Album",
    permissions = { @Permission(strings = { Manifest.permission.WRITE_EXTERNAL_STORAGE }, alias = "storage") }
)
public class AlbumPlugin extends Plugin {

    @PluginMethod
    public void saveImage(PluginCall call) {
        if (call.getString("path") == null) {
            call.reject("path がありません");
            return;
        }
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q && getPermissionState("storage") != PermissionState.GRANTED) {
            requestPermissionForAlias("storage", call, "storagePermissionCallback");
            return;
        }
        saveInBackground(call);
    }

    @PermissionCallback
    private void storagePermissionCallback(PluginCall call) {
        if (getPermissionState("storage") == PermissionState.GRANTED) {
            saveInBackground(call);
        } else {
            JSObject ret = new JSObject();
            ret.put("saved", false);
            ret.put("reason", "permission");
            call.resolve(ret);
        }
    }

    private void saveInBackground(PluginCall call) {
        new Thread(() -> {
            JSObject ret = new JSObject();
            try {
                String album = call.getString("album", "ラーコレ");
                String name = "ramen_" + new SimpleDateFormat("yyyyMMdd_HHmmss", Locale.US).format(new Date()) + ".jpg";
                Uri source = Uri.parse(call.getString("path"));
                if (source.getScheme() == null) source = Uri.fromFile(new File(call.getString("path")));
                ContentResolver resolver = getContext().getContentResolver();
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                    ContentValues values = new ContentValues();
                    values.put(MediaStore.Images.Media.DISPLAY_NAME, name);
                    values.put(MediaStore.Images.Media.MIME_TYPE, "image/jpeg");
                    values.put(MediaStore.Images.Media.RELATIVE_PATH, Environment.DIRECTORY_PICTURES + "/" + album);
                    values.put(MediaStore.Images.Media.IS_PENDING, 1);
                    Uri target = resolver.insert(MediaStore.Images.Media.getContentUri(MediaStore.VOLUME_EXTERNAL_PRIMARY), values);
                    if (target == null) throw new Exception("アルバムに場所を作れませんでした");
                    try (InputStream in = resolver.openInputStream(source); OutputStream out = resolver.openOutputStream(target)) {
                        copy(in, out);
                    }
                    values.clear();
                    values.put(MediaStore.Images.Media.IS_PENDING, 0);
                    resolver.update(target, values, null, null);
                    ret.put("uri", target.toString());
                } else {
                    File dir = new File(Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_PICTURES), album);
                    if (!dir.exists() && !dir.mkdirs()) throw new Exception("フォルダを作れませんでした");
                    File file = new File(dir, name);
                    try (InputStream in = resolver.openInputStream(source); OutputStream out = new FileOutputStream(file)) {
                        copy(in, out);
                    }
                    MediaScannerConnection.scanFile(getContext(), new String[] { file.getAbsolutePath() }, new String[] { "image/jpeg" }, null);
                    ret.put("uri", Uri.fromFile(file).toString());
                }
                ret.put("saved", true);
                call.resolve(ret);
            } catch (Exception e) {
                ret.put("saved", false);
                ret.put("reason", e.getMessage());
                call.resolve(ret);
            }
        }).start();
    }

    private static void copy(InputStream in, OutputStream out) throws Exception {
        if (in == null || out == null) throw new Exception("写真を読めませんでした");
        byte[] buf = new byte[64 * 1024];
        int n;
        while ((n = in.read(buf)) > 0) out.write(buf, 0, n);
    }
}
