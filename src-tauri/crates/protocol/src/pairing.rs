//! Pairing (v1 `parseQRCode` + `genReply`): the QR code carries a link, the
//! link returns a JWT whose payload names the manager (`iss` = eid) and the
//! broker's ephemeral key (`aud` = epk). The app answers with its own key pair.

use serde::{Deserialize, Serialize};

use crate::codec::{b64, b64_decode_32};
use crate::jwt::{hmac_sha256, payload_unverified, sign_hs256};
use crate::keys::KeyPair;
use crate::{Error, Result};

/// Payload of the pairing request JWT (`GET link` → `request`). The module
/// issues `{jti, exp, iss, aud}`; v1 also copied an `eat` claim into its reply
/// when present and silently dropped it when absent, so it is optional here and
/// echoed back exactly as received (number or string).
#[derive(Debug, Clone, Deserialize, PartialEq, Eq)]
pub struct PairingRequest {
    pub jti: String,
    #[serde(default)]
    pub eat: Option<serde_json::Value>,
    #[serde(default)]
    pub exp: Option<u64>,
    /// Manager public key, base64 (EncedoID).
    pub iss: String,
    /// Broker ephemeral public key for this pairing, base64.
    pub aud: String,
}

impl PairingRequest {
    pub fn from_jwt(token: &str) -> Result<Self> {
        let v = payload_unverified(token)?;
        let missing = ["jti", "iss", "aud"].into_iter().find(|k| v.get(k).and_then(|x| x.as_str()).is_none());
        if let Some(k) = missing {
            return Err(Error::MalformedField("pairing request", k));
        }
        serde_json::from_value(v).map_err(|_| Error::Malformed("pairing request payload"))
    }

    /// `now > exp` when the module set an expiry.
    pub fn expired(&self, now: u64) -> bool {
        self.exp.map(|e| now > e).unwrap_or(false)
    }

    pub fn eid(&self) -> Result<[u8; 32]> {
        b64_decode_32(&self.iss).ok_or(Error::Malformed("eid"))
    }

    pub fn epk(&self) -> Result<[u8; 32]> {
        b64_decode_32(&self.aud).ok_or(Error::Malformed("epk"))
    }
}

#[derive(Serialize)]
struct ReplyClaims<'a> {
    jti: &'a str,
    #[serde(skip_serializing_if = "Option::is_none")]
    eat: Option<&'a serde_json::Value>,
    iss: String,
    aud: &'a str,
    epk: &'a str,
    label: &'a str,
}

/// Body of `POST link` (accept) and `DELETE link` (refuse).
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct PairingReply {
    pub reply: String,
    pub fid: String,
    pub mac: String,
    pub aid: String,
}

/// Build the reply for `request` with the app's fresh key pair, `label`
/// (device name shown in the Manager) and `fid` (push token).
///
/// `reply = JWT(S1 = X25519(aid_prv, eid), {jti, eat, iss: aid, aud: eid, epk, label})`,
/// `mac = base64(HMAC-SHA256(reply || fid, X25519(aid_prv, epk)))`.
pub fn reply(request: &PairingRequest, app: &KeyPair, label: &str, fid: &str) -> Result<PairingReply> {
    let eid = request.eid()?;
    let epk = request.epk()?;
    let aid = b64(&app.public_bytes());
    let s1 = app.shared(&eid);
    let claims = ReplyClaims { jti: &request.jti, eat: request.eat.as_ref(), iss: aid.clone(), aud: &request.iss, epk: &request.aud, label };
    let jwt = sign_hs256(&claims, &s1);
    let s_epk = app.shared(&epk);
    let mac = b64(&hmac_sha256(&s_epk, format!("{jwt}{fid}").as_bytes()));
    Ok(PairingReply { reply: jwt, fid: fid.to_string(), mac, aid })
}

/// The six digits a person compares on the Manager and on this phone after a
/// pairing: SHA-256 of `"encedo-pair-code"` followed by the reply JWT, first
/// four bytes big-endian, mod 10^6. The Manager gets the same reply from the
/// broker before it lets the module take the phone's key (hem-sdk-js
/// `pairingCode`, `registerExtAuth` `onReply`); the reply carries this phone's
/// key and the pairing's jti, so a phone that scanned the code in someone
/// else's place shows other digits.
pub fn pairing_code(reply: &str) -> String {
    use sha2::{Digest, Sha256};
    let d = Sha256::new().chain_update(b"encedo-pair-code").chain_update(reply.as_bytes()).finalize();
    let n = u32::from_be_bytes([d[0], d[1], d[2], d[3]]);
    format!("{:06}", n % 1_000_000)
}

#[cfg(test)]
mod code_tests {
    use super::pairing_code;

    /// The vectors of hem-sdk-js `test/sdk.test.mjs`, so both ends agree.
    #[test]
    fn pairing_code_matches_the_sdk() {
        assert_eq!(pairing_code("PHONE-REPLY"), "515646");
        assert_eq!(pairing_code("eyJhbGciOiJIUzI1NiJ9.e30.x"), "331103");
    }
}
