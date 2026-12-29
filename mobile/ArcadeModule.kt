package gg.ngg.arcade

import okhttp3.*
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.RequestBody.Companion.toRequestBody
import org.json.JSONObject
import run.stingjs.runtime.*
import java.io.IOException

class ArcadeModule : StingNativeModule {
    override val name = "Arcade"
    override val version = "1.0.0"
    private val origin = "__NGG_ORIGIN__"
    @Volatile private var cookie: Cookie? = null
    @Volatile private var sink: StingNativeModuleEventEmitter? = null
    @Volatile private var socket: WebSocket? = null
    private val client = OkHttpClient.Builder().followRedirects(false).followSslRedirects(false)
        .cookieJar(object: CookieJar {
            override fun loadForRequest(url: HttpUrl) = listOfNotNull(cookie?.takeIf { it.matches(url) && it.expiresAt > System.currentTimeMillis() })
            override fun saveFromResponse(url: HttpUrl, cookies: List<Cookie>) {
                cookies.firstOrNull { it.name=="__Host-ngg_guest" && it.secure && it.hostOnly && it.httpOnly }?.let { cookie=it }
            }
        }).build()

    override fun callSync(method:String, arguments:List<Any?>): Any? =
        throw StingNativeModuleError("E_ASYNC","Use the asynchronous arcade client")

    override fun setEventEnabled(event:String,enabled:Boolean,emit:StingNativeModuleEventEmitter) {
        sink = if(enabled) emit else null
    }
    override fun onApplicationLifecycle(event:StingApplicationLifecycleEvent) {
        if(event==StingApplicationLifecycleEvent.RUNTIME_DISPOSING){
            sink=null; socket?.cancel(); client.dispatcher.cancelAll(); cookie=null
        }
    }
    override fun callAsync(method:String, arguments:List<Any?>, completion:StingNativeModuleCompletion) {
        if(method=="close"){ socket?.cancel(); socket=null; completion(StingNativeModuleResult.Success(null)); return }
        val path=arguments.firstOrNull() as? String
        if(path==null || !Regex("/api/arcade/(guest|auth/(request|verify|logout)|rooms(/[0-9a-f]{32}(/(entry|join|move|rematch|socket))?)?)").matches(path)){
            completion(StingNativeModuleResult.Failure(StingNativeModuleError("E_PATH","Invalid game path")));return
        }
        val request=Request.Builder().url(origin+path).header("Origin",origin)
        if(method=="watch"){
            socket?.cancel()
            socket=client.newWebSocket(request.build(),object:WebSocketListener(){
                private fun emit(ws:WebSocket,content:String){
                    if (ws===socket) sink?.invoke(JSONObject().put("path",path).put("body",content).toString())
                }
                override fun onMessage(webSocket:WebSocket,text:String)=emit(webSocket,text)
                override fun onFailure(webSocket:WebSocket,t:Throwable,response:Response?)=emit(webSocket,"")
                override fun onClosing(webSocket:WebSocket,code:Int,reason:String){webSocket.close(1000,null);emit(webSocket,"")}
            })
            completion(StingNativeModuleResult.Success(null));return
        }
        val body=arguments.getOrNull(1) as? String
        if(!body.isNullOrEmpty())request.post(body.toRequestBody("application/json".toMediaType()))
        client.newCall(request.build()).enqueue(object:Callback{
            override fun onFailure(call:Call,e:IOException)=completion(StingNativeModuleResult.Failure(e))
            override fun onResponse(call:Call,response:Response){
                response.use {
                    val content=try {it.body?.string()}catch(_:IOException){null}
                    completion(if(content!=null) StingNativeModuleResult.Success(content) else StingNativeModuleResult.Failure(IOException("Empty game response")))
                }
            }
        })
    }
}
