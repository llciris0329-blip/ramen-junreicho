package io.github.fullmoonsatoshisudo.ramenjunreicho;

import android.os.Bundle;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        // このアプリだけのプラグイン（写真をアルバムに保存する）を登録する
        registerPlugin(AlbumPlugin.class);
        super.onCreate(savedInstanceState);
    }
}
