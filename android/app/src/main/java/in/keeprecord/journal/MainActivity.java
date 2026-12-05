package in.keeprecord.journal;

import android.os.Bundle;
import android.graphics.Color;
import androidx.activity.EdgeToEdge;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        EdgeToEdge.enable(this);
        getWindow().setStatusBarColor(Color.rgb(11, 17, 23));
        getWindow().setNavigationBarColor(Color.rgb(8, 13, 20));
    }
}
