package io.github.fullmoonsatoshisudo.ramenjunreicho;

import android.view.View;
import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowInsetsCompat;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/**
 * 画面の上下のシステムバー（ステータスバー・ナビゲーションバー）の高さを dp で返す、このアプリだけの小さなプラグイン。
 * 下のバナーの位置を決めるために使う：AdMob のプラグインは、バナーの margin に「ナビゲーションバー（systemBars と
 * displayCutout の下側の inset）」を自分で足す。WebView の CSS が知っている高さ（--safe-area-inset-bottom）と食い違っても
 * バナーの位置が正しくなるよう、JS 側で「プラグインが足す高さ」を知って margin から差し引く（docs/spec.md 21章）。
 * 同じ種類の inset（systemBars | displayCutout）を、WebView のいまの inset から読む（AdMob のプラグインも同じ種類を使う）。
 */
@CapacitorPlugin(name = "Insets")
public class InsetsPlugin extends Plugin {
    @PluginMethod
    public void get(PluginCall call) {
        getActivity().runOnUiThread(() -> {
            JSObject r = new JSObject();
            View v = getBridge().getWebView();
            WindowInsetsCompat w = v == null ? null : ViewCompat.getRootWindowInsets(v);
            if (w == null) {
                r.put("ok", false);
            } else {
                float d = getContext().getResources().getDisplayMetrics().density;
                Insets i = w.getInsets(WindowInsetsCompat.Type.systemBars() | WindowInsetsCompat.Type.displayCutout());
                boolean ime = w.isVisible(WindowInsetsCompat.Type.ime());
                r.put("ok", true);
                r.put("top", i.top / d);
                r.put("bottom", i.bottom / d);
                r.put("ime", ime);
            }
            call.resolve(r);
        });
    }
}
