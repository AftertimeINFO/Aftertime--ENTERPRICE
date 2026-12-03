# Aftertime 1.67.0: OpenBao of the platform (service openbao of compose.yaml, profile «openbao»).
# Integrated storage (raft) in the volume openbao_data; the static seal unseals at every start with the key
# /openbao/seal/unseal.key (OPENBAO_SEAL_DIR of .env, outside git). Without the key the server does not start.

storage "raft" {
  path    = "/openbao/file"
  node_id = "aftertime"
}

listener "tcp" {
  address     = "0.0.0.0:8200"
  # only inside the Docker network of the platform: no port on the host
  tls_disable = true
}

seal "static" {
  current_key_id = "aftertime-1"
  current_key    = "file:///openbao/seal/unseal.key"
}

disable_mlock = true
api_addr      = "http://openbao:8200"
cluster_addr  = "http://openbao:8201"
ui            = false
